# BESHCHINOR: nasiya va kassa daftari

Next.js 16 (App Router) + Supabase. Vercel'da `nasiya-next` loyihasi, funksiyalar `bom1` (Mumbay) mintaqasida, Supabase bilan bir joyda.

## Rollar
- **Admin**: hamma narsa (statistika, tahrirlash, o'chirish, sozlamalar, foydalanuvchilar).
- **Xodim**: nasiya/to'lov yozish, mijoz qo'shish, raqami yo'q mijozga raqam qo'shish, kassaga kirim/chiqim; o'zi kiritgan amalni 15 daqiqa ichida o'chirish.

Birinchi kirish: login `admin`, parol `APP_PASSWORD`. Keyin xodimlar Sozlamalar > Foydalanuvchilar'da qo'shiladi.

## Xabarnomalar
Mijoz Telegram botga ulangan bo'lsa Telegram, aks holda SMS (moizvonki.ru, do'kon telefonidagi SIM-karta orqali).

## Muhit o'zgaruvchilari
`.env.example` ga qarang.

## Buyruqlar
`npm test` · `npm run typecheck` · `npm run lint` · `npm run build`
