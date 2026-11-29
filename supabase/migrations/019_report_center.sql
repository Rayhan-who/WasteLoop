-- 019 · Report centre: listing IDs and screenshot evidence
--
-- 1. Every listing gets a short public ID ("WL-7K3P9X") that people can read
--    out, type, or paste into a report. It is random (no counts leak), uses
--    no look-alike characters (0/O, 1/I/L), and never changes.
-- 2. Reports can carry up to three screenshots, stored in a private bucket
--    ("report-evidence") that only the reporter and admins can read.
-- 3. A listing report records the listing ID at the time of reporting, so the
--    admin still sees which post it was if the listing is later removed.
-- 4. lookup_listing_ref() lets a member find a listing by its ID before
--    reporting it: only listings they can already see (public, their own, or
--    one they requested), with no private fields.

-- ---------------------------------------------------------------------------
-- 1. Listing IDs
-- ---------------------------------------------------------------------------
create or replace function public.new_listing_ref()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  code text;
begin
  loop
    code := 'WL-';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.listings where ref_code = code);
  end loop;
  return code;
end;
$$;

revoke execute on function public.new_listing_ref() from public, anon;
grant execute on function public.new_listing_ref() to authenticated;

alter table public.listings add column ref_code text;
update public.listings set ref_code = public.new_listing_ref() where ref_code is null;
alter table public.listings
  alter column ref_code set default public.new_listing_ref(),
  alter column ref_code set not null,
  add constraint listings_ref_code_format check (ref_code ~ '^WL-[2-9A-HJKMNP-Z]{6}$');
create unique index listings_ref_code_key on public.listings (ref_code);

-- The ID is permanent: nobody, admins included, can change it.
create or replace function public.listings_ref_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.ref_code := old.ref_code;
  return new;
end;
$$;

create trigger listings_ref_immutable before update of ref_code on public.listings
  for each row execute function public.listings_ref_immutable();

-- Expose the ID on the public read model (appended, so existing columns keep their positions).
create or replace view public.listings_public
with (security_barrier = true)
as
select
  l.id,
  l.provider_id,
  l.title,
  l.description,
  l.waste_type,
  l.quantity_value,
  l.quantity_unit,
  l.offer_type,
  l.price_amount,
  l.currency,
  l.available_from,
  l.available_until,
  public.snap_point(l.pickup_point)                                    as pickup_point,
  extensions.st_y(public.snap_point(l.pickup_point)::extensions.geometry) as approx_lat,
  extensions.st_x(public.snap_point(l.pickup_point)::extensions.geometry) as approx_lng,
  l.pickup_area_label,
  l.status,
  l.view_count,
  l.created_at,
  l.updated_at,
  p.display_name                                                       as provider_display_name,
  p.org_name                                                           as provider_org_name,
  exists (
    select 1 from public.organisations o
    where o.owner_id = l.provider_id and o.verification_status = 'approved'
  )                                                                    as provider_verified,
  (
    select ph.storage_path from public.listing_photos ph
    where ph.listing_id = l.id
    order by ph.sort_order
    limit 1
  )                                                                    as cover_photo_path,
  l.ref_code
from public.listings l
join public.profiles p on p.id = l.provider_id
where (l.status = 'reserved' or (l.status = 'available' and l.available_until > now()))
  and not p.is_suspended
  and p.deactivated_at is null;

-- Normalise what a person types: "wl 7k3p9x", "7K3P9X", "WL-7k3p9x" → "WL-7K3P9X".
create or replace function public.normalize_listing_ref(p_input text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when v ~ '^(WL)?[2-9A-HJKMNP-Z]{6}$' then 'WL-' || right(v, 6)
    else null
  end
  from (select regexp_replace(upper(coalesce(p_input, '')), '[^A-Z0-9]', '', 'g') as v) s;
$$;

-- Find a listing by its ID (or by its uuid) for the report form. Only
-- listings the caller can already see: public ones, their own, ones they
-- have requested, or any for an admin. No private fields are returned.
create or replace function public.lookup_listing_ref(p_ref text default null, p_listing_id uuid default null)
returns table (
  id                uuid,
  ref_code          text,
  title             text,
  waste_type        public.waste_type,
  status            public.listing_status,
  provider_id       uuid,
  provider_name     text,
  cover_photo_path  text,
  created_at        timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.ref_code, l.title, l.waste_type, l.status, l.provider_id,
         coalesce(p.org_name, p.display_name),
         (select ph.storage_path from public.listing_photos ph where ph.listing_id = l.id order by ph.sort_order limit 1),
         l.created_at
  from public.listings l
  join public.profiles p on p.id = l.provider_id
  where (select auth.uid()) is not null
    and (
      (p_ref is not null and l.ref_code = public.normalize_listing_ref(p_ref))
      or (p_ref is null and l.id = p_listing_id)
    )
    and (
      l.provider_id = (select auth.uid())
      or public.is_admin()
      or exists (select 1 from public.requests r where r.listing_id = l.id and r.taker_id = (select auth.uid()))
      or exists (select 1 from public.listings_public lp where lp.id = l.id)
    )
  limit 1;
$$;

revoke execute on function public.lookup_listing_ref(text, uuid) from public, anon;
grant execute on function public.lookup_listing_ref(text, uuid) to authenticated;
grant execute on function public.normalize_listing_ref(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2/3. Report evidence and listing ID snapshot
-- ---------------------------------------------------------------------------
alter table public.reports
  add column evidence_paths text[] not null default '{}',
  add column listing_ref text,
  add constraint reports_evidence_max check (cardinality(evidence_paths) <= 3);

update public.reports r
   set listing_ref = l.ref_code
  from public.listings l
 where r.target_type = 'listing' and l.id = r.target_id and r.listing_ref is null;

-- On insert: screenshots must sit in the reporter's own folder, and a listing
-- report gets the listing's ID (the client cannot supply its own).
create or replace function public.reports_prepare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p text;
begin
  foreach p in array coalesce(new.evidence_paths, '{}') loop
    if split_part(p, '/', 1) <> new.reporter_id::text or p like '%..%' then
      raise exception 'WL:bad_evidence' using errcode = '42501';
    end if;
  end loop;
  if new.target_type = 'listing' then
    select l.ref_code into new.listing_ref from public.listings l where l.id = new.target_id;
    if new.listing_ref is null then
      raise exception 'WL:not_found' using errcode = 'P0002';
    end if;
  else
    new.listing_ref := null;
  end if;
  return new;
end;
$$;

create trigger reports_prepare before insert on public.reports
  for each row execute function public.reports_prepare();

-- Admins handle reports; they cannot rewrite what was reported.
create or replace function public.reports_evidence_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.evidence_paths := old.evidence_paths;
  new.listing_ref := old.listing_ref;
  new.detail := old.detail;
  new.reason := old.reason;
  new.target_type := old.target_type;
  new.target_id := old.target_id;
  new.reporter_id := old.reporter_id;
  return new;
end;
$$;

create trigger reports_evidence_immutable before update on public.reports
  for each row execute function public.reports_evidence_immutable();

-- ---------------------------------------------------------------------------
-- Storage: report-evidence (private)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-evidence', 'report-evidence', false, 5 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "reporters and admins read report evidence"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'report-evidence'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin()))
  );

create policy "users upload report evidence to their own folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'report-evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "users delete their own report evidence"
  on storage.objects for delete to authenticated
  using (bucket_id = 'report-evidence' and (storage.foldername(name))[1] = (select auth.uid())::text);
