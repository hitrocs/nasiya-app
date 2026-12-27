-- Telegram bot orqali ovozli/matnli nasiya: admin tasdiqlamaguncha kartochka shu yerda turadi.
create table if not exists public.tg_drafts (
  id text primary key,
  chat_id bigint not null,
  admin_id uuid not null references public.app_users(id),
  type text not null check (type in ('debt', 'pay')),
  customer_id text references public.customers(id),
  choices jsonb not null default '[]'::jsonb, -- bir nechta o'xshash mijoz id'lari
  amount bigint not null check (amount > 0),
  note text not null default '',
  heard text not null default '',
  seller_id uuid references public.sellers(id),
  method text check (method is null or method in ('naqd', 'humo', 'uzcard', 'click')),
  flags jsonb not null default '{}'::jsonb, -- statusOk, limitOk, overpay
  status text not null default 'open' check (status in ('open', 'saving', 'saved', 'cancelled')),
  message_id bigint,
  created_at timestamptz not null default now()
);
create index if not exists tg_drafts_chat_idx on public.tg_drafts (chat_id, created_at desc);
alter table public.tg_drafts enable row level security;
revoke all on public.tg_drafts from anon, authenticated;
