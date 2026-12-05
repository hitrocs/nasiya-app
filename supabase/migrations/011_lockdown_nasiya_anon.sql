-- Eski sayt (brauzerdan anon kalit bilan bazaga yozardi) o'chirildi: nasiya jadvallariga ochiq kirish yopiladi.
-- Baza faqat serverdan (service_role) ochiladi. Novvoylar jadvallari (bakers, baker_entries) atayin tegilmagan.
do $$
declare
  t text;
  r record;
begin
  foreach t in array array['customers', 'customer_txns', 'cash_entries', 'partners', 'partner_txns'] loop
    for r in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', r.policyname, t);
    end loop;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
