-- Mijozni o'chirish (yumshoq): ro'yxat va hisoblardan chiqadi, bazada iz qoladi, kerak bo'lsa tiklanadi.
alter table public.customers add column if not exists deleted_at timestamptz;
alter table public.customers add column if not exists deleted_by text;

-- O'chirilgan mijozlar barcha ko'rinish va hisoblardan chiqariladi (ustunlar o'zgarmaydi)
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
where c.deleted_at is null
group by c.id;
revoke all on public.customer_summary from anon, authenticated;

-- Statistikada ham o'chirilgan mijozlarning amallari hisobga olinmaydi
create or replace function public.ledger_stats(p_from timestamptz, p_to timestamptz)
returns table (debt_sum bigint, debt_cnt bigint, pay_sum bigint, pay_cnt bigint)
language sql stable security invoker set search_path = public as $$
  select
    coalesce(sum(t.amount) filter (where t.type = 'debt'), 0)::bigint,
    count(*) filter (where t.type = 'debt'),
    coalesce(sum(t.amount) filter (where t.type = 'pay'), 0)::bigint,
    count(*) filter (where t.type = 'pay')
  from public.customer_txns t
  join public.customers c on c.id = t.customer_id and c.deleted_at is null
  where not coalesce(t.deleted, false) and t.date >= p_from and t.date < p_to
$$;

create or replace function public.staff_day_stats(p_from timestamptz, p_to timestamptz)
returns table (login text, debt_cnt bigint, debt_sum bigint, pay_cnt bigint, pay_sum bigint, over_limit_cnt bigint)
language sql stable security invoker set search_path = public as $$
  select
    coalesce(t.created_by, '—'),
    count(*) filter (where t.type = 'debt'),
    coalesce(sum(t.amount) filter (where t.type = 'debt'), 0)::bigint,
    count(*) filter (where t.type = 'pay'),
    coalesce(sum(t.amount) filter (where t.type = 'pay'), 0)::bigint,
    count(*) filter (where t.over_limit)
  from public.customer_txns t
  join public.customers c on c.id = t.customer_id and c.deleted_at is null
  where not coalesce(t.deleted, false) and t.date >= p_from and t.date < p_to
  group by 1
  order by 3 desc
$$;

-- Telefon bo'yicha qidiruv (bot ulanishi) ham o'chirilganlarni topmaydi
create or replace function public.customers_by_phone(p_digits text)
returns setof public.customers
language sql stable security invoker set search_path = public as $$
  select * from public.customers
  where deleted_at is null and regexp_replace(coalesce(phone, ''), '\D', '', 'g') = p_digits
$$;

revoke all on function public.ledger_stats(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.staff_day_stats(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.customers_by_phone(text) from public, anon, authenticated;
grant execute on function public.ledger_stats(timestamptz, timestamptz) to service_role;
grant execute on function public.staff_day_stats(timestamptz, timestamptz) to service_role;
grant execute on function public.customers_by_phone(text) to service_role;
