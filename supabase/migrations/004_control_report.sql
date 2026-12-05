-- Qarz nazorati, raqam yig'ish va kunlik hisobot uchun.

-- 1) Mijoz nasiya limiti (bo'sh = umumiy limit ishlaydi) va raqam qachon qo'shilgani
alter table public.customers add column if not exists credit_limit bigint check (credit_limit is null or credit_limit >= 0);
alter table public.customers add column if not exists phone_updated_at timestamptz;

-- 2) Limitdan oshib yozilgan nasiya belgisi (hisobot uchun)
alter table public.customer_txns add column if not exists over_limit boolean not null default false;

-- 3) Admin Telegram (kunlik hisobot shu chatga keladi)
alter table public.app_users add column if not exists tg_chat_id bigint;
alter table public.app_users add column if not exists tg_linked_at timestamptz;

-- 4) Umumiy sozlamalar (masalan, umumiy nasiya limiti)
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;

-- 5) Mijoz balansi + oxirgi to'lov, birinchi amal va limit (yangi ustunlar oxiriga qo'shiladi)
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
  max(t.date) filter (where not coalesce(t.deleted, false)) as last_txn,
  c.tg_notify,
  max(t.date) filter (where not coalesce(t.deleted, false) and t.type = 'pay') as last_pay,
  min(t.date) filter (where not coalesce(t.deleted, false)) as first_txn,
  c.credit_limit
from public.customers c
left join public.customer_txns t on t.customer_id = c.id
group by c.id;
revoke all on public.customer_summary from anon, authenticated;

-- 6) Admin ko'rsatkichlari: raqam yig'ish va muddati o'tgan qarz
--    Qarz yoshi = oxirgi to'lovdan (to'lamagan bo'lsa, birinchi amaldan) beri o'tgan vaqt
create or replace function public.admin_overview(p_overdue_days int default 30)
returns table (
  customers bigint,
  with_phone bigint,
  tg_linked bigint,
  debtors bigint,
  debtors_no_phone bigint,
  overdue_cnt bigint,
  overdue_sum bigint
)
language sql stable security invoker set search_path = public as $$
  select
    count(*),
    count(*) filter (where length(phone_digits) = 12 and phone_digits like '998%'),
    count(*) filter (where tg_chat_id is not null),
    count(*) filter (where balance < 0),
    count(*) filter (where balance < 0 and not (length(phone_digits) = 12 and phone_digits like '998%')),
    count(*) filter (where balance < 0 and coalesce(last_pay, first_txn) < now() - make_interval(days => p_overdue_days)),
    coalesce(sum(-balance) filter (where balance < 0 and coalesce(last_pay, first_txn) < now() - make_interval(days => p_overdue_days)), 0)::bigint
  from public.customer_summary
$$;

-- 7) Kunlik hisobot: xodimlar kesimida
create or replace function public.staff_day_stats(p_from timestamptz, p_to timestamptz)
returns table (login text, debt_cnt bigint, debt_sum bigint, pay_cnt bigint, pay_sum bigint, over_limit_cnt bigint)
language sql stable security invoker set search_path = public as $$
  select
    coalesce(created_by, '—'),
    count(*) filter (where type = 'debt'),
    coalesce(sum(amount) filter (where type = 'debt'), 0)::bigint,
    count(*) filter (where type = 'pay'),
    coalesce(sum(amount) filter (where type = 'pay'), 0)::bigint,
    count(*) filter (where over_limit)
  from public.customer_txns
  where not coalesce(deleted, false) and date >= p_from and date < p_to
  group by 1
  order by 3 desc
$$;

revoke all on function public.admin_overview(int) from public, anon, authenticated;
revoke all on function public.staff_day_stats(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_overview(int) to service_role;
grant execute on function public.staff_day_stats(timestamptz, timestamptz) to service_role;
