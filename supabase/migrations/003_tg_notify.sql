-- Mijoz Telegram kabinetida xabarnomani o'chirib/yoqishi mumkin (ulanish saqlanib qoladi)
alter table public.customers add column if not exists tg_notify boolean not null default true;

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
  c.tg_notify
from public.customers c
left join public.customer_txns t on t.customer_id = c.id
group by c.id;
revoke all on public.customer_summary from anon, authenticated;
