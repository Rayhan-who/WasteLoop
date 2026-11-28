-- 013 · The exchange: requests, messaging, pickups, handover (FR-5.x, FR-6.1–6.3)
--       plus the notification core (FR-9.1) and the impact conversion (FR-10.x).
--
-- Every exchange step is one SECURITY DEFINER function that checks the caller
-- and the current state, then changes everything that step touches in one
-- transaction (e.g. accepting a request also reserves the listing and tells
-- the other requesters). Clients lose direct write access to requests,
-- pickups and messages, so the rules cannot be bypassed through the API.
-- The same rules are mirrored in src/lib/exchange/transitions.ts (unit-tested)
-- so the UI only offers valid actions.
--
-- Errors are raised as 'WL:<code>' and mapped to translated messages.
set search_path = public, extensions;

-- ===========================================================================
-- Notifications core
-- ===========================================================================
alter table public.notifications
  add column if not exists actor_id uuid references public.profiles (id) on delete set null,
  add column if not exists dispatched_at timestamptz;

create index if not exists notifications_undispatched_idx on public.notifications (created_at) where dispatched_at is null;

-- Internal: write one notification. Text is rendered from type + params in
-- the reader's language (src/messages/*.json → notificationTypes). A user who
-- turned off in-app alerts for this type still gets the row, already read.
create or replace function public.create_notification(
  p_user uuid, p_type text, p_params jsonb, p_link text, p_actor uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_channels public.notification_channel[];
begin
  if p_user is null then return null; end if;
  select channels into v_channels
  from public.notification_preferences
  where user_id = p_user and notification_type = p_type;

  insert into public.notifications (user_id, type, title, body, params, link_url, actor_id, read_at)
  values (
    p_user, p_type, p_type, '', coalesce(p_params, '{}'::jsonb), p_link, p_actor,
    case when v_channels is not null and not ('in_app' = any (v_channels)) then now() end
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.create_notification(uuid, text, jsonb, text, uuid) from public, anon, authenticated;

-- Live unread badge and chat (Supabase Realtime respects RLS).
do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_catalog.pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notifications') then
      alter publication supabase_realtime add table public.notifications;
    end if;
    if not exists (select 1 from pg_catalog.pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'messages') then
      alter publication supabase_realtime add table public.messages;
    end if;
  end if;
end;
$$;

-- ===========================================================================
-- Impact conversion (FR-10.x). Documented in the README; mirrored in
-- src/lib/impact/conversion.ts and checked by tests.
--   kg → as is · litre → 0.92 kg for oil (energy feedstock), else 1 kg
--   item → 0.4 kg food, 0.05 kg plastic, else 0.5 kg
--   bag → 2 kg plastic, else 5 kg
-- ===========================================================================
create or replace function public.quantity_to_kg(p_value numeric, p_unit public.quantity_unit, p_type public.waste_type)
returns numeric
language sql
immutable
parallel safe
set search_path = ''
as $$
  select round(p_value * case p_unit
    when 'kg' then 1
    when 'litre' then case when p_type = 'energy_feedstock' then 0.92 else 1 end
    when 'item' then case p_type when 'edible_food' then 0.4 when 'plastic_recyclable' then 0.05 else 0.5 end
    when 'bag' then case when p_type = 'plastic_recyclable' then 2 else 5 end
  end, 2);
$$;

-- ===========================================================================
-- Lock down direct writes. Inserting requests/messages and every status
-- change now goes through the functions below.
-- ===========================================================================
drop policy if exists requests_insert_taker on public.requests;
drop policy if exists requests_update_party on public.requests;
drop policy if exists messages_insert_party on public.messages;
drop policy if exists pickups_insert_party on public.pickups;
drop policy if exists pickups_update_party on public.pickups;
revoke insert, update, delete on public.requests from authenticated;
revoke insert, update, delete on public.pickups from authenticated;
revoke insert on public.messages from authenticated;

-- Owners can no longer move a listing into or out of reserved/collected by
-- hand: only the exchange functions (trusted) do that.
create or replace function public.listings_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or public.is_admin()
     or current_setting('wasteloop.trusted_op', true) = 'on' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status not in ('draft', 'available') then
      raise exception 'A new listing must be a draft or available' using errcode = '42501';
    end if;
    new.view_count := 0;
    new.flagged_for_review := false;
    new.collected_at := null;
    return new;
  end if;

  if old.status = 'removed' then
    raise exception 'This listing was removed by a moderator' using errcode = '42501';
  end if;
  if new.status = 'removed' then
    raise exception 'Only a moderator can remove a listing' using errcode = '42501';
  end if;
  if new.status is distinct from old.status
     and (new.status in ('reserved', 'collected') or old.status in ('reserved', 'collected')) then
    raise exception 'WL:listing_locked' using errcode = '42501';
  end if;
  new.flagged_for_review := old.flagged_for_review;
  new.view_count := old.view_count;
  new.provider_id := old.provider_id;
  return new;
end;
$$;

-- ===========================================================================
-- Helpers
-- ===========================================================================
create or replace function public.display_name_of(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(org_name, display_name) from public.profiles where id = p_user;
$$;

revoke execute on function public.display_name_of(uuid) from public, anon;

-- The request, its listing and the caller's side, locked for update.
create or replace function public.exchange_context(p_request uuid)
returns table (
  request_id uuid, request_status public.request_status, taker_id uuid, listing_id uuid,
  provider_id uuid, listing_status public.listing_status, listing_title text, offer_type public.listing_offer_type,
  available_from timestamptz, available_until timestamptz, side text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  select r.id, r.status, r.taker_id, l.id, l.provider_id, l.status, l.title, l.offer_type,
         l.available_from, l.available_until,
         case when (select auth.uid()) = l.provider_id then 'provider'
              when (select auth.uid()) = r.taker_id then 'taker' end
  from public.requests r
  join public.listings l on l.id = r.listing_id
  where r.id = p_request
  for update of r, l;
end;
$$;

revoke execute on function public.exchange_context(uuid) from public, anon, authenticated;

-- ===========================================================================
-- FR-5.1 request a listing
-- ===========================================================================
create or replace function public.exchange_create_request(p_listing uuid, p_message text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_listing record;
  v_id uuid;
begin
  if v_uid is null then raise exception 'WL:session_expired'; end if;
  if not public.is_active_user() then raise exception 'WL:not_allowed'; end if;
  if not public.has_taker_role() then raise exception 'WL:not_taker'; end if;

  select l.id, l.provider_id, l.status, l.title, l.available_until into v_listing
  from public.listings l where l.id = p_listing for update;
  if not found or not public.listing_is_public(p_listing) then raise exception 'WL:not_found'; end if;
  if v_listing.provider_id = v_uid then raise exception 'WL:own_listing'; end if;
  if v_listing.status <> 'available' or v_listing.available_until <= now() then raise exception 'WL:not_available'; end if;
  if exists (select 1 from public.requests where listing_id = p_listing and taker_id = v_uid and status in ('pending', 'accepted')) then
    raise exception 'WL:already_requested';
  end if;

  insert into public.requests (listing_id, taker_id, message)
  values (p_listing, v_uid, left(coalesce(btrim(p_message), ''), 1000))
  returning id into v_id;

  perform public.create_notification(
    v_listing.provider_id, 'request.new',
    jsonb_build_object('listing', v_listing.title, 'name', public.display_name_of(v_uid)),
    '/requests/' || v_id, v_uid);
  return v_id;
end;
$$;

-- ===========================================================================
-- FR-5.2 accept / decline / withdraw
-- ===========================================================================
create or replace function public.exchange_accept_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  other record;
begin
  select * into c from public.exchange_context(p_request);
  if not found then raise exception 'WL:not_found'; end if;
  if c.side is distinct from 'provider' then raise exception 'WL:not_allowed'; end if;
  if c.request_status <> 'pending' then raise exception 'WL:not_allowed'; end if;
  if c.listing_status <> 'available' then raise exception 'WL:not_available'; end if;
  if c.available_until <= now() then raise exception 'WL:window_passed'; end if;

  perform public.begin_trusted_op();
  update public.requests set status = 'accepted', decided_at = now() where id = p_request;
  update public.listings set status = 'reserved' where id = c.listing_id;

  perform public.create_notification(c.taker_id, 'request.accepted',
    jsonb_build_object('listing', c.listing_title, 'name', public.display_name_of(c.provider_id)),
    '/requests/' || p_request, c.provider_id);

  -- Everyone else waiting is told it is reserved; their requests stay pending
  -- in case this exchange is cancelled and the listing comes back.
  for other in
    select id, taker_id from public.requests where listing_id = c.listing_id and status = 'pending' and id <> p_request
  loop
    perform public.create_notification(other.taker_id, 'request.reserved_elsewhere',
      jsonb_build_object('listing', c.listing_title), '/requests/' || other.id, c.provider_id);
  end loop;
end;
$$;

create or replace function public.exchange_decline_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  select * into c from public.exchange_context(p_request);
  if not found then raise exception 'WL:not_found'; end if;
  if c.side is distinct from 'provider' or c.request_status <> 'pending' then raise exception 'WL:not_allowed'; end if;

  update public.requests set status = 'declined', decided_at = now() where id = p_request;
  perform public.create_notification(c.taker_id, 'request.declined',
    jsonb_build_object('listing', c.listing_title, 'name', public.display_name_of(c.provider_id)),
    '/requests/' || p_request, c.provider_id);
end;
$$;

create or replace function public.exchange_withdraw_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  select * into c from public.exchange_context(p_request);
  if not found then raise exception 'WL:not_found'; end if;
  if c.side is distinct from 'taker' or c.request_status <> 'pending' then raise exception 'WL:not_allowed'; end if;

  update public.requests set status = 'withdrawn', decided_at = now() where id = p_request;
  perform public.create_notification(c.provider_id, 'request.withdrawn',
    jsonb_build_object('listing', c.listing_title, 'name', public.display_name_of(c.taker_id)),
    '/requests/' || p_request, c.taker_id);
end;
$$;

-- Used when an account is deactivated.
create or replace function public.withdraw_my_pending_requests()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  update public.requests set status = 'withdrawn', decided_at = now()
  where taker_id = (select auth.uid()) and status = 'pending';
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ===========================================================================
-- Cancel an accepted exchange (either side). The listing becomes available
-- again (or expired if its window has passed). A paid sale is refunded.
-- ===========================================================================
create or replace function public.exchange_cancel(p_request uuid, p_reason text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_other uuid;
  v_paid record;
begin
  select * into c from public.exchange_context(p_request);
  if not found then raise exception 'WL:not_found'; end if;
  if c.side is null or c.request_status <> 'accepted' then raise exception 'WL:not_allowed'; end if;
  if exists (select 1 from public.pickups where request_id = p_request and status = 'completed') then
    raise exception 'WL:already_completed';
  end if;

  perform public.begin_trusted_op();
  update public.requests set status = 'cancelled', decided_at = now() where id = p_request;
  update public.pickups set status = 'cancelled', cancelled_reason = left(coalesce(btrim(p_reason), ''), 500)
    where request_id = p_request and status <> 'completed';
  update public.listings
     set status = case when available_until > now() then 'available'::public.listing_status else 'expired'::public.listing_status end
   where id = c.listing_id and status = 'reserved';

  select id, payer_id into v_paid from public.transactions where request_id = p_request and status = 'paid';
  if found then
    update public.transactions set status = 'refunded' where id = v_paid.id;
  end if;

  v_other := case when c.side = 'provider' then c.taker_id else c.provider_id end;
  perform public.create_notification(v_other, 'exchange.cancelled',
    jsonb_build_object('listing', c.listing_title, 'name', public.display_name_of((select auth.uid())),
                       'reason', left(coalesce(btrim(p_reason), ''), 200)),
    '/requests/' || p_request, (select auth.uid()));
end;
$$;

-- ===========================================================================
-- FR-5.3 messaging: only on accepted requests. Consecutive messages produce
-- one unread notification, not one per message.
-- ===========================================================================
create or replace function public.exchange_send_message(p_request uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_uid uuid := (select auth.uid());
  v_other uuid;
  v_id uuid;
  v_body text := btrim(coalesce(p_body, ''));
begin
  if char_length(v_body) = 0 or char_length(v_body) > 2000 then raise exception 'WL:invalid'; end if;
  select r.status, r.taker_id, l.provider_id, l.title into c
  from public.requests r join public.listings l on l.id = r.listing_id where r.id = p_request;
  if not found then raise exception 'WL:not_found'; end if;
  if v_uid not in (c.taker_id, c.provider_id) or c.status <> 'accepted' then raise exception 'WL:not_allowed'; end if;

  insert into public.messages (request_id, sender_id, body) values (p_request, v_uid, v_body) returning id into v_id;

  v_other := case when v_uid = c.provider_id then c.taker_id else c.provider_id end;
  if not exists (
    select 1 from public.notifications
    where user_id = v_other and type = 'message.new' and read_at is null and link_url = '/requests/' || p_request
  ) then
    perform public.create_notification(v_other, 'message.new',
      jsonb_build_object('listing', c.title, 'name', public.display_name_of(v_uid), 'preview', left(v_body, 80)),
      '/requests/' || p_request, v_uid);
  end if;
  return v_id;
end;
$$;

-- ===========================================================================
-- FR-6.1 pickup scheduling: propose (or reschedule), confirm, cancel.
-- The time must be in the future and inside the listing's window (the
-- pickups_validate_window trigger also enforces the window).
-- ===========================================================================
create or replace function public.exchange_propose_pickup(p_request uuid, p_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_uid uuid := (select auth.uid());
  v_existing record;
  v_type text;
  v_other uuid;
begin
  select * into c from public.exchange_context(p_request);
  if not found then raise exception 'WL:not_found'; end if;
  if c.side is null or c.request_status <> 'accepted' then raise exception 'WL:not_allowed'; end if;
  if p_at <= now() then raise exception 'WL:time_past'; end if;
  if p_at < c.available_from or p_at > c.available_until then raise exception 'WL:outside_window'; end if;

  select id, status into v_existing from public.pickups where request_id = p_request for update;
  if found and v_existing.status = 'completed' then raise exception 'WL:already_completed'; end if;

  if not found then
    insert into public.pickups (request_id, scheduled_at, status, proposed_by) values (p_request, p_at, 'proposed', v_uid);
    v_type := 'pickup.proposed';
  else
    update public.pickups
       set scheduled_at = p_at,
           status = case when v_existing.status = 'cancelled' then 'proposed'::public.pickup_status else 'rescheduled'::public.pickup_status end,
           proposed_by = v_uid, provider_confirmed = false, taker_confirmed = false,
           reminder_24h_sent_at = null, reminder_2h_sent_at = null, cancelled_reason = null
     where id = v_existing.id;
    v_type := case when v_existing.status = 'cancelled' then 'pickup.proposed' else 'pickup.rescheduled' end;
  end if;

  v_other := case when c.side = 'provider' then c.taker_id else c.provider_id end;
  perform public.create_notification(v_other, v_type,
    jsonb_build_object('listing', c.listing_title, 'name', public.display_name_of(v_uid), 'at', p_at),
    '/requests/' || p_request, v_uid);
end;
$$;

create or replace function public.exchange_confirm_pickup(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_uid uuid := (select auth.uid());
  p record;
begin
  select * into c from public.exchange_context(p_request);
  if not found then raise exception 'WL:not_found'; end if;
  if c.side is null or c.request_status <> 'accepted' then raise exception 'WL:not_allowed'; end if;
  select id, status, proposed_by, scheduled_at into p from public.pickups where request_id = p_request for update;
  if not found or p.status not in ('proposed', 'rescheduled') then raise exception 'WL:not_allowed'; end if;
  if p.proposed_by = v_uid then raise exception 'WL:own_proposal'; end if;
  if p.scheduled_at <= now() then raise exception 'WL:time_past'; end if;

  update public.pickups set status = 'confirmed' where id = p.id;
  perform public.create_notification(p.proposed_by, 'pickup.confirmed',
    jsonb_build_object('listing', c.listing_title, 'name', public.display_name_of(v_uid), 'at', p.scheduled_at),
    '/requests/' || p_request, v_uid);
end;
$$;

create or replace function public.exchange_cancel_pickup(p_request uuid, p_reason text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_uid uuid := (select auth.uid());
  v_other uuid;
begin
  select * into c from public.exchange_context(p_request);
  if not found then raise exception 'WL:not_found'; end if;
  if c.side is null or c.request_status <> 'accepted' then raise exception 'WL:not_allowed'; end if;
  update public.pickups
     set status = 'cancelled', cancelled_reason = left(coalesce(btrim(p_reason), ''), 500),
         provider_confirmed = false, taker_confirmed = false
   where request_id = p_request and status in ('proposed', 'rescheduled', 'confirmed');
  if not found then raise exception 'WL:not_allowed'; end if;

  v_other := case when c.side = 'provider' then c.taker_id else c.provider_id end;
  perform public.create_notification(v_other, 'pickup.cancelled',
    jsonb_build_object('listing', c.listing_title, 'name', public.display_name_of(v_uid), 'reason', left(coalesce(btrim(p_reason), ''), 200)),
    '/requests/' || p_request, v_uid);
end;
$$;

-- ===========================================================================
-- FR-5.4 mutual handover confirmation. When both sides confirm: the pickup
-- completes, the listing is collected, two impact records are written
-- (FR-10.x) and reviews unlock (FR-8.x). A for-sale listing must be paid first.
-- ===========================================================================
create or replace function public.exchange_confirm_handover(p_request uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_uid uuid := (select auth.uid());
  p record;
  l record;
  v_kg numeric;
  v_other uuid;
  v_pc boolean;
  v_tc boolean;
begin
  select * into c from public.exchange_context(p_request);
  if not found then raise exception 'WL:not_found'; end if;
  if c.side is null or c.request_status <> 'accepted' then raise exception 'WL:not_allowed'; end if;
  select id, status, provider_confirmed, taker_confirmed into p from public.pickups where request_id = p_request for update;
  if not found or p.status <> 'confirmed' then raise exception 'WL:pickup_not_confirmed'; end if;
  if c.offer_type = 'for_sale'
     and not exists (select 1 from public.transactions where request_id = p_request and status = 'paid') then
    raise exception 'WL:payment_required';
  end if;

  if c.side = 'provider' then
    update public.pickups set provider_confirmed = true where id = p.id returning provider_confirmed, taker_confirmed into v_pc, v_tc;
  else
    update public.pickups set taker_confirmed = true where id = p.id returning provider_confirmed, taker_confirmed into v_pc, v_tc;
  end if;

  v_other := case when c.side = 'provider' then c.taker_id else c.provider_id end;

  if not (v_pc and v_tc) then
    perform public.create_notification(v_other, 'handover.confirmed',
      jsonb_build_object('listing', c.listing_title, 'name', public.display_name_of(v_uid)),
      '/requests/' || p_request, v_uid);
    return 'waiting';
  end if;

  perform public.begin_trusted_op();
  update public.pickups set status = 'completed', completed_at = now() where id = p.id;
  update public.listings set status = 'collected', collected_at = now() where id = c.listing_id;

  select waste_type, quantity_value, quantity_unit into l from public.listings where id = c.listing_id;
  v_kg := public.quantity_to_kg(l.quantity_value, l.quantity_unit, l.waste_type);
  insert into public.impact_records (user_id, role_side, listing_id, waste_type, quantity_kg, diverted_at)
  values (c.provider_id, 'provider', c.listing_id, l.waste_type, v_kg, now()),
         (c.taker_id, 'taker', c.listing_id, l.waste_type, v_kg, now())
  on conflict (listing_id, user_id, role_side) do nothing;

  perform public.create_notification(c.provider_id, 'exchange.completed',
    jsonb_build_object('listing', c.listing_title, 'kg', v_kg), '/requests/' || p_request, v_uid);
  perform public.create_notification(c.taker_id, 'exchange.completed',
    jsonb_build_object('listing', c.listing_title, 'kg', v_kg), '/requests/' || p_request, v_uid);
  return 'completed';
end;
$$;

-- ===========================================================================
-- FR-4.3 → FR-9.1: tell interested users about a newly published listing.
-- Called by the owner's publish action; each user is told once per listing.
-- ===========================================================================
create or replace function public.notify_listing_published(p_listing uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_listing record;
  u record;
  n integer := 0;
begin
  select id, provider_id, title, waste_type into v_listing from public.listings
  where id = p_listing and status = 'available';
  if not found then return 0; end if;
  if v_listing.provider_id <> (select auth.uid()) and (select auth.uid()) is not null and not public.is_admin() then
    raise exception 'WL:not_allowed';
  end if;

  for u in select user_id from public.interested_users_for_listing(p_listing) loop
    if not exists (
      select 1 from public.notifications
      where user_id = u.user_id and type = 'listing.match' and link_url = '/listings/' || p_listing
    ) then
      perform public.create_notification(u.user_id, 'listing.match',
        jsonb_build_object('listing', v_listing.title, 'stream', v_listing.waste_type, 'name', public.display_name_of(v_listing.provider_id)),
        '/listings/' || p_listing, v_listing.provider_id);
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;

-- ===========================================================================
-- FR-8.x a new review notifies the person reviewed.
-- ===========================================================================
create or replace function public.reviews_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.create_notification(new.reviewee_id, 'review.new',
    jsonb_build_object('name', public.display_name_of(new.reviewer_id), 'rating', new.rating),
    '/users/' || new.reviewee_id, new.reviewer_id);
  return new;
end;
$$;

drop trigger if exists reviews_notify on public.reviews;
create trigger reviews_notify after insert on public.reviews
  for each row execute function public.reviews_notify();

-- ===========================================================================
-- Grants for the public RPCs.
-- ===========================================================================
revoke execute on function public.exchange_create_request(uuid, text) from public, anon;
revoke execute on function public.exchange_accept_request(uuid) from public, anon;
revoke execute on function public.exchange_decline_request(uuid) from public, anon;
revoke execute on function public.exchange_withdraw_request(uuid) from public, anon;
revoke execute on function public.withdraw_my_pending_requests() from public, anon;
revoke execute on function public.exchange_cancel(uuid, text) from public, anon;
revoke execute on function public.exchange_send_message(uuid, text) from public, anon;
revoke execute on function public.exchange_propose_pickup(uuid, timestamptz) from public, anon;
revoke execute on function public.exchange_confirm_pickup(uuid) from public, anon;
revoke execute on function public.exchange_cancel_pickup(uuid, text) from public, anon;
revoke execute on function public.exchange_confirm_handover(uuid) from public, anon;
revoke execute on function public.notify_listing_published(uuid) from public, anon;

grant execute on function public.exchange_create_request(uuid, text) to authenticated;
grant execute on function public.exchange_accept_request(uuid) to authenticated;
grant execute on function public.exchange_decline_request(uuid) to authenticated;
grant execute on function public.exchange_withdraw_request(uuid) to authenticated;
grant execute on function public.withdraw_my_pending_requests() to authenticated;
grant execute on function public.exchange_cancel(uuid, text) to authenticated;
grant execute on function public.exchange_send_message(uuid, text) to authenticated;
grant execute on function public.exchange_propose_pickup(uuid, timestamptz) to authenticated;
grant execute on function public.exchange_confirm_pickup(uuid) to authenticated;
grant execute on function public.exchange_cancel_pickup(uuid, text) to authenticated;
grant execute on function public.exchange_confirm_handover(uuid) to authenticated;
grant execute on function public.notify_listing_published(uuid) to authenticated;

-- ===========================================================================
-- my_requests: the caller's exchanges with everything the requests list and
-- workspace need (listing summary, the other party, pickup, payment, unread
-- messages). Only rows where the caller is the taker or the provider. The
-- exact address is NOT included; the workspace gets it from
-- get_listing_detail(), which only returns it once a request is accepted.
--   p_side: 'incoming' (I am the provider), 'outgoing' (I am the taker), or null
-- ===========================================================================
create or replace function public.my_requests(p_side text default null, p_request uuid default null)
returns table (
  request_id uuid, side text, request_status public.request_status, message text,
  created_at timestamptz, decided_at timestamptz,
  listing_id uuid, listing_title text, waste_type public.waste_type, quantity_value numeric,
  quantity_unit public.quantity_unit, offer_type public.listing_offer_type, price_amount numeric, currency text,
  pickup_area_label text, listing_status public.listing_status, available_from timestamptz, available_until timestamptz,
  cover_photo_path text,
  counterpart_id uuid, counterpart_name text, counterpart_phone text, counterpart_verified boolean,
  pickup_status public.pickup_status, pickup_at timestamptz, pickup_proposed_by uuid,
  provider_confirmed boolean, taker_confirmed boolean, completed_at timestamptz,
  paid boolean, unread_messages integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as uid)
  select
    r.id,
    case when l.provider_id = me.uid then 'provider' else 'taker' end,
    r.status, r.message, r.created_at, r.decided_at,
    l.id, l.title, l.waste_type, l.quantity_value, l.quantity_unit, l.offer_type, l.price_amount, l.currency::text,
    l.pickup_area_label, l.status, l.available_from, l.available_until,
    (select ph.storage_path from public.listing_photos ph where ph.listing_id = l.id order by ph.sort_order limit 1),
    cp.id, coalesce(cp.org_name, cp.display_name),
    -- Phone numbers are shared only between the two parties of an accepted exchange.
    case when r.status = 'accepted' then cp.phone end,
    exists (select 1 from public.organisations o where o.owner_id = cp.id and o.verification_status = 'approved'),
    p.status, p.scheduled_at, p.proposed_by, coalesce(p.provider_confirmed, false), coalesce(p.taker_confirmed, false), p.completed_at,
    exists (select 1 from public.transactions t where t.request_id = r.id and t.status = 'paid'),
    (select count(*)::integer from public.messages m where m.request_id = r.id and m.sender_id <> me.uid and m.read_at is null)
  from public.requests r
  join public.listings l on l.id = r.listing_id
  cross join me
  join public.profiles cp on cp.id = case when l.provider_id = me.uid then r.taker_id else l.provider_id end
  left join public.pickups p on p.request_id = r.id
  where me.uid in (r.taker_id, l.provider_id)
    and (p_request is null or r.id = p_request)
    and (p_side is null
         or (p_side = 'incoming' and l.provider_id = me.uid)
         or (p_side = 'outgoing' and r.taker_id = me.uid))
  order by
    case r.status when 'accepted' then 0 when 'pending' then 1 else 2 end,
    coalesce(p.scheduled_at, r.created_at) desc
  limit 200;
$$;

revoke execute on function public.my_requests(text, uuid) from public, anon;
grant execute on function public.my_requests(text, uuid) to authenticated;
