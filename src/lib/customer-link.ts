import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

// Do'kon beradigan botga ulanish havolasi: t.me/<bot>?start=c<ID>_<imzo>
// Imzo sababli birovning ID'sini taxmin qilib havola yasab bo'lmaydi.
function sig(code: number): string {
  return createHmac("sha256", env.sessionSecret() ?? "").update(`cust:${code}`).digest("hex").slice(0, 10);
}

export function customerStartParam(code: number): string {
  return `c${code}_${sig(code)}`;
}

export function customerBotUrl(code: number): string | null {
  const bot = env.tgUsername()?.replace(/^@/, "");
  return bot ? `https://t.me/${bot}?start=${customerStartParam(code)}` : null;
}

export function parseCustomerStartParam(p: string): number | null {
  const m = /^c(\d{6})_([0-9a-f]{10})$/.exec(p);
  if (!m || !env.sessionSecret()) return null;
  const code = Number(m[1]);
  const a = Buffer.from(sig(code));
  const b = Buffer.from(m[2]);
  return a.length === b.length && timingSafeEqual(a, b) ? code : null;
}
