-- Kassa: kunlik aylanma.
-- Savdo (aylanma) = naqd savdo + Humo + Uzcard + Click + shu kuni berilgan nasiya.
-- Nasiya to'lovi savdo emas (savdo nasiya berilgan kuni hisoblangan), u "qarz qaytishi" sifatida pul tushumiga kiradi.

-- To'lov usuli: chiqim/kirim va nasiya to'lovlarida
alter table public.cash_entries add column if not exists method text not null default 'naqd'
  check (method in ('naqd', 'humo', 'uzcard', 'click'));
alter table public.cash_entries add column if not exists category text;
alter table public.customer_txns add column if not exists method text
  check (method is null or method in ('naqd', 'humo', 'uzcard', 'click'));

-- Kun yopish: kechqurun kassadagi naqd sanaladi, terminal/ilova hisobotlari kiritiladi
create table if not exists public.daily_closings (
  day date primary key,
  opening_cash bigint not null default 0 check (opening_cash >= 0), -- kun boshida kassadagi naqd
  closing_cash bigint not null default 0 check (closing_cash >= 0), -- kun oxirida sanalgan naqd
  humo bigint not null default 0 check (humo >= 0), -- terminal hisoboti (nasiya to'lovlari ham ichida)
  uzcard bigint not null default 0 check (uzcard >= 0),
  click bigint not null default 0 check (click >= 0),
  note text,
  closed_by text,
  closed_at timestamptz not null default now(),
  updated_by text,
  updated_at timestamptz
);
alter table public.daily_closings enable row level security;
revoke all on public.daily_closings from anon, authenticated;

-- Kunlik pul oqimlari (Toshkent vaqti bo'yicha kunlarga bo'lingan). Savdo ilovada hisoblanadi (src/lib/kassa.ts).
create or replace function public.daily_flows(p_from date, p_to date)
returns table (day date, kind text, method text, category text, total bigint, cnt bigint)
language sql stable security invoker set search_path = public as $$
  select (t.date at time zone 'Asia/Tashkent')::date, 'debt', null::text, null::text, sum(t.amount)::bigint, count(*)
  from public.customer_txns t join public.customers c on c.id = t.customer_id and c.deleted_at is null
  where not coalesce(t.deleted, false) and t.type = 'debt'
    and t.date >= (p_from::timestamp at time zone 'Asia/Tashkent') and t.date < ((p_to + 1)::timestamp at time zone 'Asia/Tashkent')
  group by 1
  union all
  select (t.date at time zone 'Asia/Tashkent')::date, 'pay', coalesce(t.method, 'naqd'), null, sum(t.amount)::bigint, count(*)
  from public.customer_txns t join public.customers c on c.id = t.customer_id and c.deleted_at is null
  where not coalesce(t.deleted, false) and t.type = 'pay'
    and t.date >= (p_from::timestamp at time zone 'Asia/Tashkent') and t.date < ((p_to + 1)::timestamp at time zone 'Asia/Tashkent')
  group by 1, 3
  union all
  select (e.date at time zone 'Asia/Tashkent')::date, e.type, e.method, e.category, sum(e.amount)::bigint, count(*)
  from public.cash_entries e
  where not coalesce(e.deleted, false)
    and e.date >= (p_from::timestamp at time zone 'Asia/Tashkent') and e.date < ((p_to + 1)::timestamp at time zone 'Asia/Tashkent')
  group by 1, 2, 3, 4
$$;
revoke all on function public.daily_flows(date, date) from public, anon, authenticated;
grant execute on function public.daily_flows(date, date) to service_role;
