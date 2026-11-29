-- ===========================================================================
-- 018: admin insights (FR-11.1). One call returns everything the admin
-- "mission control" dashboard shows: members, exchanges, impact, money,
-- moderation queues, trends, a live activity feed and leaderboards.
--
-- SECURITY DEFINER so the aggregates are cheap and consistent, but it refuses
-- anyone who is not an admin. It never returns message bodies (admins cannot
-- read private chats).
-- ===========================================================================

create or replace function public.admin_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not public.is_admin() then
    raise exception 'WL:not_allowed';
  end if;

  select jsonb_build_object(
    'members', (
      select jsonb_build_object(
        'total', count(*),
        'new_7d', count(*) filter (where p.created_at > now() - interval '7 days'),
        'new_30d', count(*) filter (where p.created_at > now() - interval '30 days'),
        'suspended', count(*) filter (where p.is_suspended),
        'deactivated', count(*) filter (where p.deactivated_at is not null),
        'organisations', count(*) filter (where p.org_name is not null),
        'verified', (select count(*) from public.organisations o where o.verification_status = 'approved')
      )
      from public.profiles p
    ),
    'roles', (
      select coalesce(jsonb_object_agg(role, n), '{}'::jsonb)
      from (select r.role::text as role, count(*) as n from public.user_roles r group by r.role) x
    ),
    'listings', (
      select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
      from (select l.status::text as status, count(*) as n from public.listings l group by l.status) x
    ),
    'exchanges', jsonb_build_object(
      'requests', (select count(*) from public.requests),
      'pending', (select count(*) from public.requests where status = 'pending'),
      'active', (
        select count(*) from public.requests r
        where r.status = 'accepted'
          and not exists (select 1 from public.pickups pk where pk.request_id = r.id and pk.status = 'completed')
      ),
      'completed', (select count(*) from public.pickups where status = 'completed'),
      'completed_7d', (select count(*) from public.pickups where status = 'completed' and completed_at > now() - interval '7 days'),
      'cancelled', (select count(*) from public.requests where status in ('cancelled', 'withdrawn', 'declined'))
    ),
    'impact', jsonb_build_object(
      -- Each completed exchange writes one row per side; count it once (provider side).
      'kg', (select coalesce(sum(quantity_kg), 0) from public.impact_records where role_side = 'provider'),
      'by_stream', (
        select coalesce(jsonb_object_agg(waste_type, kg), '{}'::jsonb)
        from (select i.waste_type::text as waste_type, sum(i.quantity_kg) as kg from public.impact_records i where i.role_side = 'provider' group by i.waste_type) x
      )
    ),
    'money', jsonb_build_object(
      'paid_total', (select coalesce(sum(amount), 0) from public.transactions where status = 'paid'),
      'paid_count', (select count(*) from public.transactions where status = 'paid'),
      'refunded_count', (select count(*) from public.transactions where status = 'refunded')
    ),
    'queues', jsonb_build_object(
      'open_reports', (select count(*) from public.reports where status = 'open'),
      'reported_accounts', (
        select count(distinct coalesce(case when r.target_type = 'user' then r.target_id end, l.provider_id))
        from public.reports r left join public.listings l on r.target_type = 'listing' and l.id = r.target_id
        where r.status = 'open'
      ),
      'verifications', (select count(*) from public.organisations where verification_status in ('pending', 'more_info')),
      'removals', (select count(*) from public.data_removal_requests where status = 'open')
    ),
    -- Sign-ups per day, last 30 days (oldest first, zero-filled).
    'signups_daily', (
      select jsonb_agg(jsonb_build_object('d', to_char(d, 'YYYY-MM-DD'), 'n', coalesce(c.n, 0)) order by d)
      from generate_series((now() at time zone 'Asia/Dhaka')::date - 29, (now() at time zone 'Asia/Dhaka')::date, interval '1 day') as d
      left join (
        select (created_at at time zone 'Asia/Dhaka')::date as day, count(*) as n from public.profiles group by 1
      ) c on c.day = d::date
    ),
    -- Completed exchanges per ISO week, last 12 weeks.
    'exchanges_weekly', (
      select jsonb_agg(jsonb_build_object('w', to_char(w, 'YYYY-MM-DD'), 'n', coalesce(c.n, 0)) order by w)
      from generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()), interval '1 week') as w
      left join (
        select date_trunc('week', completed_at) as wk, count(*) as n from public.pickups where status = 'completed' group by 1
      ) c on c.wk = w
    ),
    -- The 20 most recent events across the platform.
    'activity', (
      select coalesce(jsonb_agg(e order by (e ->> 'at') desc), '[]'::jsonb)
      from (
        select u.e from (
        select * from (
          select jsonb_build_object('kind', 'signup', 'at', p.created_at, 'label', coalesce(p.org_name, p.display_name), 'ref', p.id) as e
          from public.profiles p order by p.created_at desc limit 20
        ) a
        union all
        select * from (
          select jsonb_build_object('kind', 'listing', 'at', l.created_at, 'label', l.title, 'sub', coalesce(pp.org_name, pp.display_name), 'ref', l.id)
          from public.listings l join public.profiles pp on pp.id = l.provider_id
          where l.status <> 'draft' order by l.created_at desc limit 20
        ) b
        union all
        select * from (
          select jsonb_build_object('kind', 'exchange', 'at', pk.completed_at, 'label', l.title, 'ref', r.id)
          from public.pickups pk join public.requests r on r.id = pk.request_id join public.listings l on l.id = r.listing_id
          where pk.status = 'completed' and pk.completed_at is not null order by pk.completed_at desc limit 20
        ) c
        union all
        select * from (
          select jsonb_build_object('kind', 'report', 'at', r.created_at, 'label', r.reason, 'sub', r.target_type::text, 'ref', r.id)
          from public.reports r order by r.created_at desc limit 20
        ) d
        union all
        select * from (
          select jsonb_build_object('kind', 'request', 'at', r.created_at, 'label', l.title, 'sub', coalesce(tp.org_name, tp.display_name), 'ref', r.id)
          from public.requests r join public.listings l on l.id = r.listing_id join public.profiles tp on tp.id = r.taker_id
          order by r.created_at desc limit 20
        ) f
        ) u(e)
        order by (u.e ->> 'at') desc
        limit 20
      ) feed(e)
    ),
    -- Top contributors by kg diverted (both sides of each exchange count for the member).
    'top_members', (
      select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'kg', kg) order by kg desc), '[]'::jsonb)
      from (
        select p.id, coalesce(p.org_name, p.display_name) as name, sum(i.quantity_kg) as kg
        from public.impact_records i join public.profiles p on p.id = i.user_id
        group by p.id, p.org_name, p.display_name
        order by kg desc
        limit 5
      ) t
    ),
    -- Accounts with the most open reports (against them or their listings).
    'most_reported', (
      select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'n', n) order by n desc), '[]'::jsonb)
      from (
        select p.id, coalesce(p.org_name, p.display_name) as name, count(*) as n
        from public.reports r
        left join public.listings l on r.target_type = 'listing' and l.id = r.target_id
        join public.profiles p on p.id = coalesce(case when r.target_type = 'user' then r.target_id end, l.provider_id)
        where r.status = 'open'
        group by p.id, p.org_name, p.display_name
        order by n desc
        limit 5
      ) m
    )
  ) into v;

  return v;
end;
$$;

revoke execute on function public.admin_dashboard() from public, anon;
grant execute on function public.admin_dashboard() to authenticated;
