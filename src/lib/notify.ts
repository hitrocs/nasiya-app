import "server-only";
import { db } from "@/lib/supabase";
import { configStatus, env } from "@/lib/env";
import { dayStart, fmt, fmtDate, fmtTime, toE164 } from "@/lib/format";
import { buildSmsText, buildTelegramText, type MessageInput } from "@/lib/messages";
import { cabinetInlineButton, esc, tgSend } from "@/lib/telegram";
import { sendSms } from "@/lib/sms";
import { countSmsSentToday } from "@/lib/queries";
import type { NotifyOutcome } from "@/lib/types";

export interface NotifyInput {
  customer: { id: string; name: string; phone: string | null; tg_chat_id: number | null };
  txnId: string;
  type: "debt" | "pay";
  amount: number;
  note?: string;
  date: string;
  balanceAfter: number; // manfiy = nasiya
}

const msgInput = (i: NotifyInput): MessageInput => ({
  customerName: i.customer.name,
  type: i.type,
  amount: i.amount,
  note: i.note,
  date: i.date,
  balanceAfter: i.balanceAfter,
});

async function logNotification(row: {
  customer_id: string;
  txn_id: string | null;
  channel: "telegram" | "sms";
  to_address: string;
  body: string;
  status: "sent" | "failed" | "skipped";
  error?: string;
}) {
  try {
    await db().from("notifications").insert({ ...row, error: row.error ?? null });
  } catch {
    // jurnal yozilmasa ham asosiy amal buzilmasin
  }
}

// Telegram ulangan bo'lsa doim Telegram (bepul). SMS faqat sotuvchi tanlagan bo'lsa (sms: true):
// Telegram ulanmagan mijozga, yoki Telegram ishlamay qolsa zaxira sifatida.
export async function notifyCustomer(i: NotifyInput, opts: { sms?: boolean } = {}): Promise<NotifyOutcome> {
  const smsAllowed = opts.sms !== false;
  const phone = toE164(i.customer.phone);

  if (i.customer.tg_chat_id) {
    const body = buildTelegramText(msgInput(i), env.shopName());
    const r = await tgSend(i.customer.tg_chat_id, body, cabinetInlineButton("Batafsil", "nasiya"));
    await logNotification({
      customer_id: i.customer.id,
      txn_id: i.txnId,
      channel: "telegram",
      to_address: String(i.customer.tg_chat_id),
      body,
      status: r.ok ? "sent" : "failed",
      error: r.error,
    });
    if (r.ok) return { channel: "telegram", status: "sent" };
    if (r.blocked) {
      // Foydalanuvchi botni bloklagan: ulanishni uzamiz, keyingi safar SMS ketadi
      await db().from("customers").update({ tg_chat_id: null }).eq("id", i.customer.id);
    }
    if (!phone || !smsAllowed) return { channel: "telegram", status: "failed", detail: r.error };
  }

  if (!smsAllowed) return { channel: "sms", status: "off" };

  if (!phone) {
    return { channel: "none", status: "skipped", detail: "Mijozda to'g'ri telefon raqami yo'q" };
  }

  const body = buildSmsText(msgInput(i), env.shopName());
  if (!configStatus().sms) {
    await logNotification({ customer_id: i.customer.id, txn_id: i.txnId, channel: "sms", to_address: phone, body, status: "skipped", error: "SMS (Moizvonki) sozlanmagan" });
    return { channel: "sms", status: "skipped", detail: "SMS (Moizvonki) sozlanmagan" };
  }

  try {
    const sent = await countSmsSentToday(dayStart(new Date()));
    if (sent >= env.smsDailyLimit()) {
      await logNotification({ customer_id: i.customer.id, txn_id: i.txnId, channel: "sms", to_address: phone, body, status: "skipped", error: "Kunlik SMS limiti tugagan" });
      return { channel: "sms", status: "skipped", detail: "Kunlik SMS limiti tugagan" };
    }
  } catch {
    // hisoblab bo'lmasa ham yuboramiz
  }

  const r = await sendSms(phone, body);
  await logNotification({
    customer_id: i.customer.id,
    txn_id: i.txnId,
    channel: "sms",
    to_address: phone,
    body,
    status: r.ok ? "sent" : "failed",
    error: r.error,
  });
  return r.ok ? { channel: "sms", status: "sent" } : { channel: "sms", status: "failed", detail: r.error };
}

export function outcomeText(o: NotifyOutcome | undefined): string {
  if (!o || o.status === "off") return "";
  if (o.status === "sent") return o.channel === "telegram" ? " Telegramga xabar yuborildi." : " SMS yuborildi.";
  if (o.status === "skipped") return ` Xabar yuborilmadi: ${o.detail ?? "o'tkazib yuborildi"}.`;
  return ` Xabar yuborilmadi: ${o.detail ?? "xatolik"}.`;
}

/** Xato yozilgan amal bekor qilinganda mijozga xabar (Telegram, bo'lmasa SMS). Mijoz ismi ishlatilmaydi. */
export async function notifyCancel(
  c: NotifyInput["customer"],
  t: { txnId: string; type: "debt" | "pay"; amount: number; date: string; balanceAfter: number },
): Promise<NotifyOutcome> {
  const shop = env.shopName();
  const what = t.type === "debt" ? "nasiya" : "to'lov";
  const b = t.balanceAfter;
  const bal = b < 0 ? `Qarzingiz: ${fmt(-b)} so'm` : b > 0 ? `Haqingiz: ${fmt(b)} so'm` : "Qarzingiz yo'q";
  const when = `${fmtDate(t.date)} ${fmtTime(t.date)}`;
  if (c.tg_chat_id) {
    const body = `ℹ️ <b>${esc(shop)}</b>\n${when} dagi ${fmt(t.amount)} so'mlik ${what} xato yozilgan edi, bekor qilindi.\n${bal}`;
    const r = await tgSend(c.tg_chat_id, body);
    await logNotification({ customer_id: c.id, txn_id: t.txnId, channel: "telegram", to_address: String(c.tg_chat_id), body, status: r.ok ? "sent" : "failed", error: r.error });
    if (r.ok) return { channel: "telegram", status: "sent" };
  }
  const phone = toE164(c.phone);
  if (!phone) return { channel: "none", status: "skipped", detail: "Mijozda to'g'ri telefon raqami yo'q" };
  const body = `${shop}: ${when} dagi ${fmt(t.amount)} so'mlik ${what} xato yozilgan edi, bekor qilindi. ${bal}`;
  if (!configStatus().sms) return { channel: "sms", status: "skipped", detail: "SMS (Moizvonki) sozlanmagan" };
  const r = await sendSms(phone, body);
  await logNotification({ customer_id: c.id, txn_id: t.txnId, channel: "sms", to_address: phone, body, status: r.ok ? "sent" : "failed", error: r.error });
  return r.ok ? { channel: "sms", status: "sent" } : { channel: "sms", status: "failed", detail: r.error };
}
