"use server";

import { headers } from "next/headers";
import { assertSession } from "@/lib/auth";
import { env } from "@/lib/env";
import { toE164 } from "@/lib/format";
import { sendSms } from "@/lib/smsgate";
import { tgCall } from "@/lib/telegram";

export async function installTelegramWebhook(): Promise<{ ok: boolean; message: string }> {
  await assertSession();
  if (!env.tgToken() || !env.tgSecret()) return { ok: false, message: "TELEGRAM_BOT_TOKEN va TELEGRAM_WEBHOOK_SECRET kerak" };
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return { ok: false, message: "Sayt manzili aniqlanmadi" };
  const url = `https://${host}/api/telegram`;
  const r = await tgCall("setWebhook", { url, secret_token: env.tgSecret(), allowed_updates: ["message"], drop_pending_updates: true });
  return r.ok ? { ok: true, message: `Webhook o'rnatildi: ${url}` } : { ok: false, message: r.error ?? "Webhook o'rnatilmadi" };
}

export async function sendTestSms(phone: string): Promise<{ ok: boolean; message: string }> {
  await assertSession();
  const e164 = toE164(phone);
  if (!e164) return { ok: false, message: "Telefon raqami to'liq emas" };
  const r = await sendSms(e164, `${env.shopName()}: test xabar. SMS shlyuz ishlayapti.`);
  return r.ok ? { ok: true, message: "Test SMS shlyuzga yuborildi. Telefon yuborishini kuting." } : { ok: false, message: r.error ?? "Yuborilmadi" };
}
