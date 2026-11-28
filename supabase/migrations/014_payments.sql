-- 014 · Payments for for-sale listings (FR-7.1–7.3)
--
-- WasteLoop never holds funds: a payment provider (mock today; SSLCommerz or
-- bKash later, see README → Payments) takes the money, and these functions
-- only record what happened. Free and donation listings can never produce a
-- charge: payment_start refuses them, and the transactions table's CHECK +
-- composite foreign key (migration 005) make such a row impossible anyway.
set search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- payment_start: the taker of an accepted for-sale exchange starts paying.
-- Reuses an open pending transaction so retries don't pile up.
-- ---------------------------------------------------------------------------
create or replace function public.payment_start(p_request uuid, p_provider text default 'mock')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_id uuid;
begin
  select r.id, r.status, r.taker_id, l.id as listing_id, l.provider_id, l.offer_type, l.price_amount, l.currency
    into c
  from public.requests r join public.listings l on l.id = r.listing_id
  where r.id = p_request
  for update of r;
  if not found then raise exception 'WL:not_found'; end if;
  if c.taker_id <> (select auth.uid()) then raise exception 'WL:not_allowed'; end if;
  if c.status <> 'accepted' then raise exception 'WL:not_allowed'; end if;
  if c.offer_type <> 'for_sale' then raise exception 'WL:not_for_sale'; end if;          -- FR-7.3
  if exists (select 1 from public.transactions where request_id = p_request and status = 'paid') then
    raise exception 'WL:already_paid';
  end if;
  if exists (select 1 from public.pickups where request_id = p_request and status = 'completed') then
    raise exception 'WL:already_completed';
  end if;

  select id into v_id from public.transactions
  where request_id = p_request and status = 'pending' and provider = left(coalesce(p_provider, 'mock'), 40)
  order by created_at desc limit 1;
  if found then return v_id; end if;

  insert into public.transactions (listing_id, request_id, payer_id, payee_id, amount, currency, status, provider)
  values (c.listing_id, p_request, c.taker_id, c.provider_id, c.price_amount, c.currency, 'pending', left(coalesce(p_provider, 'mock'), 40))
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.payment_start(uuid, text) from public, anon;
grant execute on function public.payment_start(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- payment_record_result: record the provider's verified outcome. Called only
-- by trusted server code (the payment callback), never by clients.
-- Paid → receipt number (trigger, FR-7.2) and notifications to both sides.
-- ---------------------------------------------------------------------------
create or replace function public.payment_record_result(p_transaction uuid, p_status public.payment_status, p_provider_ref text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  v_title text;
  v_receipt text;
begin
  if p_status not in ('paid', 'failed') then raise exception 'WL:invalid'; end if;
  select id, request_id, listing_id, payer_id, payee_id, amount, currency, status into t
  from public.transactions where id = p_transaction for update;
  if not found then raise exception 'WL:not_found'; end if;
  if t.status = 'paid' then return t.request_id; end if;          -- idempotent: callbacks may repeat
  if t.status <> 'pending' then raise exception 'WL:not_allowed'; end if;

  update public.transactions
     set status = p_status, provider_ref = left(p_provider_ref, 200)
   where id = p_transaction
   returning receipt_number into v_receipt;

  if p_status = 'paid' then
    select title into v_title from public.listings where id = t.listing_id;
    perform public.create_notification(t.payee_id, 'payment.received',
      jsonb_build_object('listing', v_title, 'name', public.display_name_of(t.payer_id), 'amount', t.amount, 'receipt', v_receipt),
      '/requests/' || t.request_id, t.payer_id);
    perform public.create_notification(t.payer_id, 'payment.paid',
      jsonb_build_object('listing', v_title, 'amount', t.amount, 'receipt', v_receipt),
      '/requests/' || t.request_id || '/receipt', t.payer_id);
  end if;
  return t.request_id;
end;
$$;

revoke execute on function public.payment_record_result(uuid, public.payment_status, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- receipt_for_request (FR-7.2): everything a printable receipt shows, for
-- the payer, the payee or an admin.
-- ---------------------------------------------------------------------------
create or replace function public.receipt_for_request(p_request uuid)
returns table (
  receipt_number text, paid_at timestamptz, amount numeric, currency text, status public.payment_status, provider text, provider_ref text,
  listing_title text, waste_type public.waste_type, quantity_value numeric, quantity_unit public.quantity_unit,
  payer_name text, payer_location text, payee_name text, payee_location text
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.receipt_number, t.paid_at, t.amount, t.currency::text, t.status, t.provider, t.provider_ref,
         l.title, l.waste_type, l.quantity_value, l.quantity_unit,
         coalesce(pa.org_name, pa.display_name), pa.general_location,
         coalesce(pe.org_name, pe.display_name), pe.general_location
  from public.transactions t
  join public.listings l on l.id = t.listing_id
  join public.profiles pa on pa.id = t.payer_id
  join public.profiles pe on pe.id = t.payee_id
  where t.request_id = p_request
    and t.status in ('paid', 'refunded')
    and ((select auth.uid()) in (t.payer_id, t.payee_id) or public.is_admin())
  order by t.paid_at desc
  limit 1;
$$;

revoke execute on function public.receipt_for_request(uuid) from public, anon;
grant execute on function public.receipt_for_request(uuid) to authenticated;
