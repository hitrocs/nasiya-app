import "server-only";
import { env } from "@/lib/env";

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
