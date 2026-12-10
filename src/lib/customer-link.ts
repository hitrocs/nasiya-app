import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

// Do'kon beradigan botga ulanish havolasi: t.me/<bot>?start=c<ID>_<imzo>
// Havolani ochgan mijoz tasdiqsiz (raqam yoki ID so'ralmasdan) o'z hisobiga ulanadi.
// Imzo sababli birovning ID'sini taxmin qilib havola yasab bo'lmaydi.
// Imzo uzunligi: QR/kartadagi havolada 10 belgi, SMS'da 8 belgi (SMS qisqaroq bo'lsin). Ikkalasi ham qabul qilinadi.
function sig(code: number, len = 10): string {
  return createHmac("sha256", env.sessionSecret() ?? "").update(`cust:${code}`).digest("hex").slice(0, len);
}

export function customerStartParam(code: number, len = 10): string {
  return `c${code}_${sig(code, len)}`;
}

export function customerBotUrl(code: number): string | null {
  const bot = env.tgUsername()?.replace(/^@/, "");
  return bot ? `https://t.me/${bot}?start=${customerStartParam(code)}` : null;
}

// SMS uchun qisqa ko'rinish: "t.me/bot?start=c281125_ab12cd34" (telefonlar buni havola qilib ko'rsatadi)
export function customerBotSmsLink(code: number | null | undefined): string | null {
  const bot = env.tgUsername()?.replace(/^@/, "");
  return bot && code ? `t.me/${bot}?start=${customerStartParam(code, 8)}` : null;
}

export function parseCustomerStartParam(p: string): number | null {
  const m = /^c(\d{6})_([0-9a-f]{8}|[0-9a-f]{10})$/.exec(p);
  if (!m || !env.sessionSecret()) return null;
  const code = Number(m[1]);
  const a = Buffer.from(sig(code, m[2].length));
  const b = Buffer.from(m[2]);
  return a.length === b.length && timingSafeEqual(a, b) ? code : null;
}
