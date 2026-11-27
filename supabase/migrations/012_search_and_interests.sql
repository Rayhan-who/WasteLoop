-- 012 · Search, distance and saved-interest matching (FR-4.1–4.4)
set search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- Distance is always measured from the COARSE public point (snap_point), never
-- the exact pickup point. Distances from exact points would let anyone
-- trilaterate the private address by searching from a few positions.
-- This expression index lets ST_DWithin on listings_public.pickup_point use GIST.
-- ---------------------------------------------------------------------------
create index if not exists listings_snapped_point_gist
  on public.listings using gist (public.snap_point(pickup_point));

-- ---------------------------------------------------------------------------
-- search_listings: the marketplace query. Filters, distance and sorting all
-- happen here, in SQL, over listings_public (§4.1). Runs as the caller.
--   p_sort: 'nearest' (needs a centre), 'newest', 'ending'
--   p_collect_by: only listings that can be collected before this time
-- ---------------------------------------------------------------------------
create or replace function public.search_listings(
  p_lat           double precision default null,
  p_lng           double precision default null,
  p_radius_km     double precision default null,
  p_waste_types   public.waste_type[] default null,
  p_offer_types   public.listing_offer_type[] default null,
  p_verified_only boolean default false,
  p_collect_by    timestamptz default null,
  p_sort          text default 'nearest',
  p_limit         integer default 20,
  p_offset        integer default 0
)
returns table (
  id                    uuid,
  title                 text,
  waste_type            public.waste_type,
  quantity_value        numeric,
  quantity_unit         public.quantity_unit,
  offer_type            public.listing_offer_type,
  price_amount          numeric,
  currency              text,
  available_from        timestamptz,
  available_until       timestamptz,
  pickup_area_label     text,
  status                public.listing_status,
  created_at            timestamptz,
  provider_display_name text,
  provider_org_name     text,
  provider_verified     boolean,
  cover_photo_path      text,
  approx_lat            double precision,
  approx_lng            double precision,
  distance_km           double precision,
  total_count           bigint
)
language sql
stable
set search_path = public, extensions
as $$
  with centre as (
    select case
             when p_lat is not null and p_lng is not null
             then st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography
           end as g
  ),
  filtered as (
    select
      lp.*,
      case when c.g is not null then st_distance(lp.pickup_point, c.g) / 1000.0 end as dist
    from public.listings_public lp
    cross join centre c
    where (p_waste_types is null or cardinality(p_waste_types) = 0 or lp.waste_type = any (p_waste_types))
      and (p_offer_types is null or cardinality(p_offer_types) = 0 or lp.offer_type = any (p_offer_types))
      and (not coalesce(p_verified_only, false) or lp.provider_verified)
      and (p_collect_by is null or lp.available_from <= p_collect_by)
      and (p_radius_km is null or c.g is null or st_dwithin(lp.pickup_point, c.g, p_radius_km * 1000.0))
  )
  select
    f.id, f.title, f.waste_type, f.quantity_value, f.quantity_unit, f.offer_type, f.price_amount,
    f.currency::text, f.available_from, f.available_until, f.pickup_area_label, f.status, f.created_at,
    f.provider_display_name, f.provider_org_name, f.provider_verified, f.cover_photo_path,
    f.approx_lat, f.approx_lng, round(f.dist::numeric, 1)::double precision,
    count(*) over ()
  from filtered f
  order by
    f.status asc,                                                      -- available before reserved
    case when p_sort = 'nearest' then f.dist end asc nulls last,
    case when p_sort = 'ending' then f.available_until end asc,
    f.created_at desc
  limit greatest(1, least(coalesce(p_limit, 20), 200))
  offset greatest(0, coalesce(p_offset, 0));
$$;

revoke execute on function public.search_listings(double precision, double precision, double precision, public.waste_type[],
  public.listing_offer_type[], boolean, timestamptz, text, integer, integer) from public, anon;
grant execute on function public.search_listings(double precision, double precision, double precision, public.waste_type[],
  public.listing_offer_type[], boolean, timestamptz, text, integer, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- my_location: the caller's own coarse location (profiles.approx_point is
-- already grid-snapped on write), used as the default search centre.
-- ---------------------------------------------------------------------------
create or replace function public.my_location()
returns table (lat double precision, lng double precision, label text)
language sql
stable
set search_path = public, extensions
as $$
  select st_y(p.approx_point::geometry), st_x(p.approx_point::geometry), p.general_location
  from public.profiles p
  where p.id = (select auth.uid()) and p.approx_point is not null;
$$;

revoke execute on function public.my_location() from public, anon;
grant execute on function public.my_location() to authenticated;

-- ---------------------------------------------------------------------------
-- interested_users_for_listing: who should hear about a newly available
-- listing (FR-4.3 → FR-9.1 "new matching listing", sent in milestone 9).
-- An interest matches when it is active, its stream / offer filters are empty
-- or include the listing's, and the listing's coarse point lies within its
-- radius. The provider never matches their own listing. Server-side only.
-- ---------------------------------------------------------------------------
create or replace function public.interested_users_for_listing(p_listing_id uuid)
returns table (user_id uuid, interest_id uuid)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select distinct on (si.user_id) si.user_id, si.id
  from public.listings_public lp
  join public.saved_interests si on si.is_active
  join public.profiles p on p.id = si.user_id and not p.is_suspended and p.deactivated_at is null
  where lp.id = p_listing_id
    and si.user_id <> lp.provider_id
    and (cardinality(si.waste_types) = 0 or lp.waste_type = any (si.waste_types))
    and (cardinality(si.offer_types) = 0 or lp.offer_type = any (si.offer_types))
    and st_dwithin(lp.pickup_point, si.centre_point, si.max_distance_km * 1000.0)
  order by si.user_id, si.created_at;
$$;

revoke execute on function public.interested_users_for_listing(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- my_interests: the caller's saved interests with the centre as lat/lng
-- (geography columns arrive as hex over the API). Runs as the caller, so
-- saved_interests RLS limits it to their own rows.
-- ---------------------------------------------------------------------------
create or replace function public.my_interests()
returns table (
  id              uuid,
  label           text,
  waste_types     public.waste_type[],
  offer_types     public.listing_offer_type[],
  max_distance_km numeric,
  is_active       boolean,
  lat             double precision,
  lng             double precision,
  created_at      timestamptz
)
language sql
stable
set search_path = public, extensions
as $$
  select si.id, si.label, si.waste_types, si.offer_types, si.max_distance_km, si.is_active,
         st_y(si.centre_point::geometry), st_x(si.centre_point::geometry), si.created_at
  from public.saved_interests si
  where si.user_id = (select auth.uid())
  order by si.created_at desc;
$$;

revoke execute on function public.my_interests() from public, anon;
grant execute on function public.my_interests() to authenticated;
