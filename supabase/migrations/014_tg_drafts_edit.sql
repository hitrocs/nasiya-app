-- Telegram kartochkasi: tahrirlash (bot qaysi javobni kutyapti) va «Qaytarish» (5 daqiqa)
alter table public.tg_drafts add column if not exists awaiting text check (awaiting is null or awaiting in ('menu', 'amount', 'customer', 'note'));
alter table public.tg_drafts add column if not exists saved_at timestamptz;
alter table public.tg_drafts drop constraint if exists tg_drafts_status_check;
alter table public.tg_drafts add constraint tg_drafts_status_check check (status in ('open', 'saving', 'saved', 'cancelled', 'undone'));
