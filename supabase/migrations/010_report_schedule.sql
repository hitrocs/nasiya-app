-- Kechki eslatma va hisobot jadvali (Toshkent = UTC+5).
-- Har bir xabar kuniga bir marta ketadi: report_events (day, kind) yozuvi bilan.
create table if not exists public.report_events (
  day date not null,
  kind text not null, -- remind1 | remind2 | final | report_closed
  sent_at timestamptz not null default now(),
  primary key (day, kind)
);
alter table public.report_events enable row level security;
revoke all on public.report_events from anon, authenticated;

-- Jadval: Supabase pg_cron + pg_net saytdagi /api/cron/kassa ni chaqiradi.
-- Kalit Vault'da saqlanadi (nomi: beshchinor_scheduler_secret), Vercel'da SCHEDULER_SECRET bilan bir xil.
create extension if not exists pg_net;
create extension if not exists pg_cron;

create or replace function public.call_kassa_cron(p_step text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_secret text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'beshchinor_scheduler_secret';
  if v_secret is null then raise exception 'scheduler secret missing'; end if;
  return net.http_post(
    url := 'https://nasiya-next.vercel.app/api/cron/kassa?step=' || p_step,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
end $$;
revoke all on function public.call_kassa_cron(text) from public, anon, authenticated;

select cron.schedule('kassa-remind1', '0 17 * * *', $$select public.call_kassa_cron('remind1')$$);  -- 22:00
select cron.schedule('kassa-remind2', '0 18 * * *', $$select public.call_kassa_cron('remind2')$$);  -- 23:00
select cron.schedule('kassa-final', '30 18 * * *', $$select public.call_kassa_cron('final')$$);     -- 23:30
