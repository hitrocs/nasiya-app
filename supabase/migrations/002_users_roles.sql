-- Admin va xodim foydalanuvchilari. Parollar scrypt bilan xeshlanadi (server tomonda).
create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  login text not null,
  name text not null default '',
  pass_hash text not null,
  role text not null check (role in ('admin', 'staff')),
  active boolean not null default true,
  session_version integer not null default 1,
  created_at timestamptz not null default now()
);
create unique index if not exists app_users_login_uq on public.app_users (lower(login));
alter table public.app_users enable row level security;
revoke all on public.app_users from anon, authenticated;

-- Kim va qachon yozgani (eski yozuvlarda bo'sh qoladi)
alter table public.customer_txns add column if not exists created_by text;
alter table public.customer_txns add column if not exists created_at timestamptz;
alter table public.cash_entries add column if not exists created_by text;
alter table public.cash_entries add column if not exists created_at timestamptz;
