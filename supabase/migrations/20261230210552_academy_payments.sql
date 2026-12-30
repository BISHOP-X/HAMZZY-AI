begin;
create table public.academy_orders (
  student uuid primary key references auth.users(id),
  created_at timestamptz not null default now(),
  bank_number text unique check (bank_number ~ '^[0-9]{10}$'),
  bank_name text,
  holder text,
  bank_started timestamptz,
  card_started timestamptz,
  card_id text unique,
  card_link text,
  checked_at timestamptz,
  check ((bank_number is null) = (bank_name is null) and (bank_number is null) = (holder is null)),
  check ((card_id is null) = (card_link is null))
);
create table public.academy_receipts (
  reference text primary key,
  student uuid not null references public.academy_orders(student),
  channel text not null check (channel in ('bank','card')),
  kobo bigint not null check (kobo > 0),
  confirmed_at timestamptz not null default now(),
  admitted boolean not null
);
create index academy_receipts_student on public.academy_receipts(student,admitted);
alter table public.academy_orders enable row level security;
alter table public.academy_receipts enable row level security;
revoke all on public.academy_orders, public.academy_receipts from public, anon, authenticated;
grant select, insert, update on public.academy_orders to anon;
grant select, insert on public.academy_receipts to anon;

-- Only the checkout server sends this additional 256-bit secret. Store its digest only.
-- A publishable API key or student JWT alone must never authorize ledger access.
create policy server_orders on public.academy_orders for all to anon using (
  sha256(convert_to(nullif(current_setting('request.headers',true),'')::json->>'x-academy-ledger','UTF8'))
  = decode('f18d52d704136c69a91c30ddbcf730dbf0416a587048508361cf1f456fe83f44','hex')
);
create policy server_receipts on public.academy_receipts for all to anon using (
  sha256(convert_to(nullif(current_setting('request.headers',true),'')::json->>'x-academy-ledger','UTF8'))
  = decode('f18d52d704136c69a91c30ddbcf730dbf0416a587048508361cf1f456fe83f44','hex')
);
commit;
