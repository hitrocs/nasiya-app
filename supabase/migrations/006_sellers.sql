-- Sotuvchilar: bitta umumiy qurilmada ishlaganda nasiya/to'lovni KIM berganini belgilash uchun.
-- Login hisoblaridan alohida: ismlar Sozlamalarda boshqariladi.
create table if not exists public.sellers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 60),
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.sellers enable row level security;
revoke all on public.sellers from anon, authenticated;

-- seller_name: o'sha paytdagi ism (keyin nomi o'zgarsa ham tarix buzilmaydi)
alter table public.customer_txns add column if not exists seller_id uuid references public.sellers(id);
alter table public.customer_txns add column if not exists seller_name text;
create index if not exists customer_txns_seller_idx on public.customer_txns (seller_id) where seller_id is not null;

-- Kunlik hisobot: sotuvchi bo'yicha (bo'lmasa login bo'yicha)
create or replace function public.staff_day_stats(p_from timestamptz, p_to timestamptz)
returns table (login text, debt_cnt bigint, debt_sum bigint, pay_cnt bigint, pay_sum bigint, over_limit_cnt bigint)
language sql stable security invoker set search_path = public as $$
  select
    coalesce(t.seller_name, t.created_by, '—'),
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
revoke all on function public.staff_day_stats(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.staff_day_stats(timestamptz, timestamptz) to service_role;
