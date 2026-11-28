-- ===========================================================================
-- 017: WasteLoop wallet (demo balance).
--
-- Every member has a wallet in BDT, kept as an append-only ledger
-- (wallet_entries); the balance is the sum of a member's entries.
--   * welcome_credit   +5,000 for every member (existing ones backfilled here,
--                      new ones by trigger at sign-up)
--   * payment_sent / payment_received   when a sale's transaction becomes paid
--   * refund_in / refund_out            when a paid transaction is refunded
-- Entries are written only by triggers and SECURITY DEFINER code; clients
-- can read their own rows and nothing else. Real top-ups and withdrawals
-- (bKash, SSLCommerz, bank) are not implemented yet: the balance is demo
-- credit, and the app labels it so (README → Decisions).
-- ===========================================================================

create table public.wallet_entries (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  amount         numeric(12, 2) not null check (amount <> 0),
  currency       char(3) not null default 'BDT',
  kind           text not null check (kind in ('welcome_credit', 'payment_sent', 'payment_received', 'refund_in', 'refund_out', 'adjustment')),
  transaction_id uuid references public.transactions (id) on delete restrict,
  created_at     timestamptz not null default now()
);

create index wallet_entries_user_idx on public.wallet_entries (user_id, created_at desc);
-- One welcome credit per member; one entry of each kind per transaction (idempotent).
create unique index wallet_entries_one_welcome on public.wallet_entries (user_id) where kind = 'welcome_credit';
create unique index wallet_entries_one_per_tx on public.wallet_entries (transaction_id, kind) where transaction_id is not null;

alter table public.wallet_entries enable row level security;
-- Supabase grants new tables to anon/authenticated by default: take it all back, then allow reads only.
revoke all on public.wallet_entries from anon, authenticated;
grant select on public.wallet_entries to authenticated;
create policy wallet_entries_select_own on public.wallet_entries
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Append-only, for every role (the ledger is the record).
create or replace function public.wallet_entries_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'wallet_entries is append-only' using errcode = '42501';
end;
$$;
create trigger wallet_entries_no_update before update on public.wallet_entries
  for each row execute function public.wallet_entries_append_only();

-- ---------------------------------------------------------------------------
-- Balance helpers.
-- ---------------------------------------------------------------------------
create or replace function public.wallet_balance_of(p_user uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(amount), 0) from public.wallet_entries where user_id = p_user;
$$;
revoke execute on function public.wallet_balance_of(uuid) from public, anon, authenticated;

create or replace function public.my_wallet_balance()
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(sum(amount), 0) from public.wallet_entries where user_id = (select auth.uid());
$$;
revoke execute on function public.my_wallet_balance() from public, anon;
grant execute on function public.my_wallet_balance() to authenticated;

-- ---------------------------------------------------------------------------
-- Welcome credit: ৳5,000 for every member.
-- ---------------------------------------------------------------------------
create or replace function public.wallet_welcome_credit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.wallet_entries (user_id, amount, kind)
  select new.id, 5000, 'welcome_credit'
  where not exists (select 1 from public.wallet_entries where user_id = new.id and kind = 'welcome_credit');
  return new;
end;
$$;
create trigger profiles_wallet_welcome after insert on public.profiles
  for each row execute function public.wallet_welcome_credit();

insert into public.wallet_entries (user_id, amount, kind)
select p.id, 5000, 'welcome_credit'
from public.profiles p
where not exists (select 1 from public.wallet_entries w where w.user_id = p.id and w.kind = 'welcome_credit');

-- ---------------------------------------------------------------------------
-- Payments and refunds move money between the two wallets.
-- ---------------------------------------------------------------------------
create or replace function public.wallet_on_transaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    insert into public.wallet_entries (user_id, amount, currency, kind, transaction_id)
    values (new.payer_id, -new.amount, new.currency, 'payment_sent', new.id),
           (new.payee_id, new.amount, new.currency, 'payment_received', new.id)
    on conflict do nothing;
  elsif new.status = 'refunded' and tg_op = 'UPDATE' and old.status = 'paid' then
    insert into public.wallet_entries (user_id, amount, currency, kind, transaction_id)
    values (new.payer_id, new.amount, new.currency, 'refund_in', new.id),
           (new.payee_id, -new.amount, new.currency, 'refund_out', new.id)
    on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger transactions_wallet after insert or update of status on public.transactions
  for each row execute function public.wallet_on_transaction();

-- Backfill payments recorded before this migration.
insert into public.wallet_entries (user_id, amount, currency, kind, transaction_id, created_at)
select t.payer_id, -t.amount, t.currency, 'payment_sent', t.id, coalesce(t.paid_at, t.created_at)
from public.transactions t where t.status in ('paid', 'refunded')
on conflict do nothing;
insert into public.wallet_entries (user_id, amount, currency, kind, transaction_id, created_at)
select t.payee_id, t.amount, t.currency, 'payment_received', t.id, coalesce(t.paid_at, t.created_at)
from public.transactions t where t.status in ('paid', 'refunded')
on conflict do nothing;
insert into public.wallet_entries (user_id, amount, currency, kind, transaction_id, created_at)
select t.payer_id, t.amount, t.currency, 'refund_in', t.id, t.updated_at
from public.transactions t where t.status = 'refunded'
on conflict do nothing;
insert into public.wallet_entries (user_id, amount, currency, kind, transaction_id, created_at)
select t.payee_id, -t.amount, t.currency, 'refund_out', t.id, t.updated_at
from public.transactions t where t.status = 'refunded'
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- payment_start: same as 014, plus a balance check (pay only what you have).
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
  if public.wallet_balance_of(c.taker_id) < c.price_amount then
    raise exception 'WL:insufficient_balance';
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
