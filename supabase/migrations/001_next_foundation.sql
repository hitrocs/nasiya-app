-- Nasiya App (Next.js versiyasi) uchun asos.
-- Eski sayt bilan MOS: mavjud jadvallar va ustunlar o'zgarmaydi, faqat qo'shiladi.

-- 1) Telegram ulanishi uchun ustunlar
alter table public.customers add column if not exists tg_chat_id bigint;
alter table public.customers add column if not exists tg_linked_at timestamptz;

-- 2) Tezlik uchun indekslar
create index if not exists customers_tg_chat_idx on public.customers (tg_chat_id) where tg_chat_id is not null;
create index if not exists customer_txns_customer_idx on public.customer_txns (customer_id);
create index if not exists customer_txns_date_idx on public.customer_txns (date desc);
create index if not exists partner_txns_partner_idx on public.partner_txns (partner_id);
create index if not exists cash_entries_date_idx on public.cash_entries (date desc);

-- 3) Yuborilgan xabarlar jurnali (faqat server / service_role ko'radi)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  customer_id text,
  txn_id text,
  channel text not null check (channel in ('telegram', 'sms')),
  to_address text not null,
  body text not null,
  status text not null check (status in ('sent', 'failed', 'skipped')),
  error text
);
create index if not exists notifications_created_idx on public.notifications (created_at desc);
alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;

-- 4) Mijoz balansi (nasiya = manfiy, haqdor = musbat), o'chirilgan amallar hisobga olinmaydi
create or replace view public.customer_summary with (security_invoker = true) as
select
  c.id,
  c.name,
  c.phone,
  c.note,
  c.created_at,
  c.tg_chat_id,
  regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') as phone_digits,
  coalesce(sum(
    case when coalesce(t.deleted, false) then 0
         when t.type = 'debt' then -t.amount
         else t.amount end
  ), 0)::bigint as balance,
  count(t.id) filter (where not coalesce(t.deleted, false)) as txn_count,
  max(t.date) filter (where not coalesce(t.deleted, false)) as last_txn
from public.customers c
left join public.customer_txns t on t.customer_id = c.id
group by c.id;
revoke all on public.customer_summary from anon, authenticated;

-- 5) Hamkor balansi (mol olindi = +, to'lov = -)
create or replace view public.partner_summary with (security_invoker = true) as
select
  p.id,
  p.name,
  p.phone,
  coalesce(sum(
    case when coalesce(t.deleted, false) then 0
         when t.type = 'buy' then t.amount
         else -t.amount end
  ), 0)::bigint as balance,
  count(t.id) filter (where not coalesce(t.deleted, false)) as txn_count
from public.partners p
left join public.partner_txns t on t.partner_id = p.id
group by p.id;
revoke all on public.partner_summary from anon, authenticated;

-- 6) Bosh sahifa statistikasi (butun jadvalni yuklamasdan)
create or replace function public.ledger_stats(p_from timestamptz, p_to timestamptz)
returns table (debt_sum bigint, debt_cnt bigint, pay_sum bigint, pay_cnt bigint)
language sql stable security invoker set search_path = public as $$
  select
    coalesce(sum(amount) filter (where type = 'debt'), 0)::bigint,
    count(*) filter (where type = 'debt'),
    coalesce(sum(amount) filter (where type = 'pay'), 0)::bigint,
    count(*) filter (where type = 'pay')
  from public.customer_txns
  where not coalesce(deleted, false) and date >= p_from and date < p_to
$$;

create or replace function public.cash_stats(p_from timestamptz, p_to timestamptz)
returns table (in_sum bigint, in_cnt bigint, out_sum bigint, out_cnt bigint)
language sql stable security invoker set search_path = public as $$
  select
    coalesce(sum(amount) filter (where type = 'in'), 0)::bigint,
    count(*) filter (where type = 'in'),
    coalesce(sum(amount) filter (where type = 'out'), 0)::bigint,
    count(*) filter (where type = 'out')
  from public.cash_entries
  where not coalesce(deleted, false) and date >= p_from and date < p_to
$$;

create or replace function public.debt_overview()
returns table (total_debt bigint, debtors bigint, total_credit bigint, customers bigint)
language sql stable security invoker set search_path = public as $$
  select
    coalesce(sum(-balance) filter (where balance < 0), 0)::bigint,
    count(*) filter (where balance < 0),
    coalesce(sum(balance) filter (where balance > 0), 0)::bigint,
    count(*)
  from public.customer_summary
$$;

-- 7) Telefon bo'yicha mijozlarni topish (bazadagi raqamlar "+998 90 123 45 67" ko'rinishida)
create or replace function public.customers_by_phone(p_digits text)
returns setof public.customers
language sql stable security invoker set search_path = public as $$
  select * from public.customers
  where regexp_replace(coalesce(phone, ''), '\D', '', 'g') = p_digits
$$;

-- 8) Funksiyalarni faqat server (service_role) chaqira oladi
revoke all on function public.ledger_stats(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.cash_stats(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.debt_overview() from public, anon, authenticated;
revoke all on function public.customers_by_phone(text) from public, anon, authenticated;
grant execute on function public.ledger_stats(timestamptz, timestamptz) to service_role;
grant execute on function public.cash_stats(timestamptz, timestamptz) to service_role;
grant execute on function public.debt_overview() to service_role;
grant execute on function public.customers_by_phone(text) to service_role;
