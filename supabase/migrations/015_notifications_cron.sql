-- 015 · Notifications delivery and scheduled jobs (FR-9.x, FR-3.5, FR-6.2)
--
-- In-app notifications are created inside the exchange functions (013) and
-- arrive live through Realtime. E-mail and SMS copies are sent by trusted
-- server code (the cron handlers) through a Dispatcher, according to each
-- user's notification_preferences. Everything here is service-role only.
set search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- FR-3.5 expire listings whose availability window has passed.
-- ---------------------------------------------------------------------------
create or replace function public.expire_listings()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  l record;
  n integer := 0;
begin
  for l in
    update public.listings set status = 'expired'
    where status = 'available' and available_until <= now()
    returning id, provider_id, title
  loop
    perform public.create_notification(l.provider_id, 'listing.expired',
      jsonb_build_object('listing', l.title), '/my-listings?tab=ended', null);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- FR-6.2 pickup reminders, 24 h and 2 h before an agreed pickup, to both sides.
-- Each reminder is sent once (reminder_*_sent_at); rescheduling resets them.
-- ---------------------------------------------------------------------------
create or replace function public.send_pickup_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
  n integer := 0;
  v_hours integer;
begin
  for p in
    select pk.id, pk.request_id, pk.scheduled_at, pk.reminder_24h_sent_at, pk.reminder_2h_sent_at,
           r.taker_id, l.provider_id, l.title
    from public.pickups pk
    join public.requests r on r.id = pk.request_id
    join public.listings l on l.id = r.listing_id
    where pk.status = 'confirmed'
      and r.status = 'accepted'
      and pk.scheduled_at > now()
      and pk.scheduled_at <= now() + interval '24 hours'
      and (pk.reminder_2h_sent_at is null)
    for update of pk
  loop
    if p.scheduled_at <= now() + interval '2 hours' then
      v_hours := 2;
      update public.pickups set reminder_2h_sent_at = now(), reminder_24h_sent_at = coalesce(reminder_24h_sent_at, now()) where id = p.id;
    elsif p.reminder_24h_sent_at is null then
      v_hours := 24;
      update public.pickups set reminder_24h_sent_at = now() where id = p.id;
    else
      continue;
    end if;
    perform public.create_notification(p.provider_id, 'pickup.reminder',
      jsonb_build_object('listing', p.title, 'at', p.scheduled_at, 'hours', v_hours), '/requests/' || p.request_id, null);
    perform public.create_notification(p.taker_id, 'pickup.reminder',
      jsonb_build_object('listing', p.title, 'at', p.scheduled_at, 'hours', v_hours), '/requests/' || p.request_id, null);
    n := n + 2;
  end loop;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- E-mail / SMS dispatch queue. Returns undelivered notifications whose
-- recipient asked for e-mail or SMS for that type, with what is needed to
-- render and send them; mark_notifications_dispatched closes them.
-- Notifications nobody asked to e-mail/SMS are closed without sending.
-- ---------------------------------------------------------------------------
create or replace function public.pending_notification_dispatch(p_limit integer default 100)
returns table (
  id uuid, user_id uuid, type text, params jsonb, link_url text, created_at timestamptz,
  email text, phone text, locale text, channels public.notification_channel[]
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Close the ones that need no e-mail/SMS.
  update public.notifications n set dispatched_at = now()
  where n.dispatched_at is null
    and not exists (
      select 1 from public.notification_preferences np
      where np.user_id = n.user_id and np.notification_type = n.type
        and (('email' = any (np.channels)) or ('sms' = any (np.channels)))
    );

  return query
  select n.id, n.user_id, n.type, n.params, n.link_url, n.created_at, p.email, p.phone, p.locale, np.channels
  from public.notifications n
  join public.profiles p on p.id = n.user_id and p.deactivated_at is null and not p.is_suspended
  join public.notification_preferences np on np.user_id = n.user_id and np.notification_type = n.type
  where n.dispatched_at is null and n.created_at > now() - interval '2 days'
  order by n.created_at
  limit greatest(1, least(coalesce(p_limit, 100), 500));
end;
$$;

create or replace function public.mark_notifications_dispatched(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  update public.notifications set dispatched_at = now() where id = any (p_ids) and dispatched_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Service role only (cron handlers and admin server code).
revoke execute on function public.expire_listings() from public, anon, authenticated;
revoke execute on function public.send_pickup_reminders() from public, anon, authenticated;
revoke execute on function public.pending_notification_dispatch(integer) from public, anon, authenticated;
revoke execute on function public.mark_notifications_dispatched(uuid[]) from public, anon, authenticated;
grant execute on function public.expire_listings() to service_role;
grant execute on function public.send_pickup_reminders() to service_role;
grant execute on function public.pending_notification_dispatch(integer) to service_role;
grant execute on function public.mark_notifications_dispatched(uuid[]) to service_role;
grant execute on function public.create_notification(uuid, text, jsonb, text, uuid) to service_role;
grant execute on function public.payment_record_result(uuid, public.payment_status, text) to service_role;
