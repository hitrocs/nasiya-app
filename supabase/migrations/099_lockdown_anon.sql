-- DIQQAT: buni FAQAT yangi (Next.js) sayt production'ga chiqib, eski sayt o'chirilgandan keyin ishga tushiring.
-- Eski sayt brauzerdan anon kalit bilan to'g'ridan-to'g'ri bazaga yozadi; bu skript shu yo'lni yopadi.
-- Natija: baza faqat serverdan (service_role) ochiladi, mijozlar ma'lumotlarini kalit bilan o'qib bo'lmaydi.

do $$
declare r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public' and 'anon' = any (roles)
  loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;
