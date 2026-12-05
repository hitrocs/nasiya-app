-- Har bir mijozga 6 xonali ID (mijoz kartasi, botga ulash, qidiruv uchun)
alter table public.customers add column if not exists code integer;

create or replace function public.gen_customer_code() returns integer
language plpgsql volatile set search_path = public as $$
declare c integer;
begin
  loop
    c := 100000 + floor(random() * 900000)::int;
    exit when not exists (select 1 from public.customers where code = c);
  end loop;
  return c;
end $$;

-- Mavjud mijozlarga ID berish (har biri alohida, takrorlanmasligi uchun)
do $$
declare r record;
begin
  for r in select id from public.customers where code is null loop
    update public.customers set code = public.gen_customer_code() where id = r.id;
  end loop;
end $$;

create unique index if not exists customers_code_uq on public.customers (code);

-- Yangi mijozga avtomatik ID
-- security definer: eski sayt (anon) mijoz qo'shganda ham ID berilsin
create or replace function public.customers_set_code() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.code is null then new.code := public.gen_customer_code(); end if;
  return new;
end $$;
drop trigger if exists customers_set_code on public.customers;
create trigger customers_set_code before insert on public.customers for each row execute function public.customers_set_code();

-- Botga ID bilan ulanishga urinishlar (suiiste'molga qarshi)
create table if not exists public.tg_link_attempts (
  id bigserial primary key,
  chat_id bigint not null,
  at timestamptz not null default now(),
  ok boolean not null default false
);
create index if not exists tg_link_attempts_chat_idx on public.tg_link_attempts (chat_id, at desc);
alter table public.tg_link_attempts enable row level security;
revoke all on public.tg_link_attempts from anon, authenticated;

revoke all on function public.gen_customer_code() from public, anon, authenticated;
revoke all on function public.customers_set_code() from public, anon, authenticated;

-- Ko'rinishga ID qo'shiladi (oxiriga)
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
  c.status_note,
  c.code
from public.customers c
left join public.customer_txns t on t.customer_id = c.id
where c.deleted_at is null
group by c.id;
revoke all on public.customer_summary from anon, authenticated;
