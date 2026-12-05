-- Mijoz statuslari. Avtomatik status ilovada to'lov intizomidan hisoblanadi (src/lib/status.ts).
-- Admin qo'lda qo'yishi mumkin: ishonchli, oddiy (avtomatikni bekor qiladi), nasiya_yoq, mashennik (bloklaydi).
alter table public.customers add column if not exists status_override text
  check (status_override is null or status_override in ('ishonchli', 'oddiy', 'nasiya_yoq', 'mashennik'));
alter table public.customers add column if not exists status_note text;
alter table public.customers add column if not exists status_set_by text;
alter table public.customers add column if not exists status_set_at timestamptz;
-- Nasiya berilgan paytdagi mijoz statusi (hisobot uchun)
alter table public.customer_txns add column if not exists cust_status text;

create or replace view public.customer_summary with (security_invoker = true) as
select
  c.id, c.name, c.phone, c.note, c.created_at, c.tg_chat_id,
  regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') as phone_digits,
  coalesce(sum(case when coalesce(t.deleted, false) then 0 when t.type = 'debt' then -t.amount else t.amount end), 0)::bigint as balance,
  count(t.id) filter (where not coalesce(t.deleted, false)) as txn_count,
  max(t.date) filter (where not coalesce(t.deleted, false)) as last_txn,
  c.tg_notify,
  max(t.date) filter (where not coalesce(t.deleted, false) and t.type = 'pay') as last_pay,
  min(t.date) filter (where not coalesce(t.deleted, false)) as first_txn,
  c.credit_limit,
  count(t.id) filter (where not coalesce(t.deleted, false) and t.type = 'pay') as pay_count,
  c.status_override,
  c.status_note
from public.customers c
left join public.customer_txns t on t.customer_id = c.id
where c.deleted_at is null
group by c.id;
revoke all on public.customer_summary from anon, authenticated;
