import "server-only";
import { env } from "@/lib/env";
import { db } from "@/lib/supabase";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface TgResult {
  ok: boolean;
  error?: string;
  blocked?: boolean; // foydalanuvchi botni to'xtatgan
}

export async function tgCall(method: string, body: Record<string, unknown>): Promise<TgResult & { result?: unknown }> {
  const token = env.tgToken();
  if (!token) return { ok: false, error: "Telegram bot sozlanmagan" };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    const j = (await res.json().catch(() => null)) as { ok?: boolean; description?: string; error_code?: number; result?: unknown } | null;
    if (j?.ok) return { ok: true, result: j.result };
    return {
      ok: false,
      error: j?.description ?? `Telegram xatosi (${res.status})`,
      blocked: j?.error_code === 403,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Telegramga ulanib bo'lmadi" };
  }
}

export function tgSend(chatId: number, html: string, extra: Record<string, unknown> = {}) {
  return tgCall("sendMessage", { chat_id: chatId, text: html, parse_mode: "HTML", disable_web_page_preview: true, ...extra });
}

export function tgEdit(chatId: number, messageId: number, html: string, extra: Record<string, unknown> = {}) {
  return tgCall("editMessageText", { chat_id: chatId, message_id: messageId, text: html, parse_mode: "HTML", disable_web_page_preview: true, ...extra });
}

export function tgAnswer(callbackId: string, text?: string, alert = false) {
  return tgCall("answerCallbackQuery", { callback_query_id: callbackId, ...(text ? { text, show_alert: alert } : {}) });
}

export function tgAction(chatId: number, action: "typing" | "record_voice" = "typing") {
  return tgCall("sendChatAction", { chat_id: chatId, action });
}

export function tgDelete(chatId: number, messageId: number) {
  return tgCall("deleteMessage", { chat_id: chatId, message_id: messageId });
}

// Admin chatidagi buyruqlar menyusi (mijozlar menyusi o'zgarmaydi)
export const ADMIN_COMMANDS = [
  { command: "bugun", description: "Bugungi nasiya va to'lovlar" },
  { command: "qarz", description: "Mijoz qarzi: /qarz Ismoil" },
  { command: "oxirgi", description: "Oxirgi 5 ta yozuv" },
  { command: "yordam", description: "Qanday ishlatish" },
];

export function setAdminCommands(chatId: number) {
  return tgCall("setMyCommands", { commands: ADMIN_COMMANDS, scope: { type: "chat", chat_id: chatId } });
}

/** Telegram'dagi faylni (ovozli xabar) yuklab oladi. */
export async function tgDownload(fileId: string, maxBytes = 2_000_000): Promise<Blob | null> {
  const token = env.tgToken();
  if (!token) return null;
  const r = await tgCall("getFile", { file_id: fileId });
  const path = (r.result as { file_path?: string; file_size?: number } | undefined)?.file_path;
  const size = (r.result as { file_size?: number } | undefined)?.file_size ?? 0;
  if (!r.ok || !path || size > maxBytes) return null;
  try {
    const res = await fetch(`https://api.telegram.org/file/bot${token}/${path}`, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

// Kabinetni ochadigan tugmalar (faqat shaxsiy chatda ishlaydi)
export function cabinetUrl(tab?: "nasiya" | "aksiya" | "profil"): string | null {
  const base = env.appUrl();
  return base ? `${base}/kabinet${tab ? `?tab=${tab}` : ""}` : null;
}

export function cabinetInlineButton(text = "🏠 Shaxsiy kabinet", tab?: "nasiya" | "aksiya" | "profil") {
  const url = cabinetUrl(tab);
  return url ? { reply_markup: { inline_keyboard: [[{ text, web_app: { url } }]] } } : {};
}

// Botni bir marta sozlash: webhook, menyu tugmasi, buyruqlar, nom va tavsif. Takror chaqirish xavfsiz.
export async function setupBot(appUrl: string): Promise<{ ok: boolean; steps: string[] }> {
  const steps: string[] = [];
  let ok = true;
  const step = async (label: string, method: string, body: Record<string, unknown>) => {
    const r = await tgCall(method, body);
    steps.push(`${r.ok ? "✓" : "✗"} ${label}${r.ok ? "" : ": " + r.error}`);
    if (!r.ok) ok = false;
  };
  const shop = env.shopName();
  await step("Webhook", "setWebhook", {
    url: `${appUrl}/api/telegram`,
    secret_token: env.tgSecret(),
    allowed_updates: ["message", "callback_query"], // tugmalar: admin ovozli nasiyani tasdiqlaydi
    drop_pending_updates: true,
  });
  await step("Kabinet tugmasi", "setChatMenuButton", {
    menu_button: { type: "web_app", text: "Kabinet", web_app: { url: `${appUrl}/kabinet` } },
  });
  await step("Buyruqlar", "setMyCommands", {
    commands: [
      { command: "kabinet", description: "Shaxsiy kabinet" },
      { command: "qarz", description: "Qarzim qancha" },
      { command: "tarix", description: "Oxirgi amallar" },
    ],
  });
  // Telegrami ulangan adminlarga alohida buyruqlar menyusi
  const { data: admins } = await db().from("app_users").select("tg_chat_id").eq("role", "admin").eq("active", true).not("tg_chat_id", "is", null);
  for (const a of admins ?? []) await step("Admin menyusi", "setMyCommands", { commands: ADMIN_COMMANDS, scope: { type: "chat", chat_id: Number(a.tg_chat_id) } });
  await step("Nomi", "setMyName", { name: shop });
  await step("Qisqa tavsif", "setMyShortDescription", {
    short_description: `${shop} do'koni: nasiyangiz va to'lovlaringiz bir joyda.`,
  });
  await step("Tavsif", "setMyDescription", {
    description:
      `${shop} do'konining mijozlar boti.\n\n` +
      "• Qarzingiz qancha ekanini istalgan vaqt ko'ring\n" +
      "• Har bir nasiya va to'lov haqida darhol xabar oling\n" +
      "• Shaxsiy kabinetda butun tarix\n\n" +
      "Boshlash uchun «Start» ni bosing va do'kondagi telefon raqamingizni yuboring.",
  });
  return { ok, steps };
}
