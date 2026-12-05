import "server-only";
import { env } from "@/lib/env";
import { moizvonkiBase } from "@/lib/sms-url";

// "Mening qo'ng'iroqlarim" (moizvonki.ru): SMS do'kon telefonidagi SIM-kartadan, Android ilovasi orqali ketadi.
// API: POST https://<domen>.moizvonki.ru/api/v1, JSON { user_name, api_key, action: "calls.send_sms", to, text }.

export interface SmsResult {
  ok: boolean;
  error?: string;
}


export async function sendSms(phoneE164: string, text: string): Promise<SmsResult> {
  const domain = env.mzDomain();
  const user = env.mzUser();
  const key = env.mzKey();
  if (!domain || !user || !key) return { ok: false, error: "Moizvonki sozlanmagan" };
  try {
    const res = await fetch(moizvonkiBase(domain), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_name: user,
        api_key: key,
        action: "calls.send_sms",
        to: phoneE164.replace(/^\+/, ""),
        text,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    const raw = await res.text().catch(() => "");
    if (!res.ok) return { ok: false, error: `Moizvonki javobi ${res.status}${raw ? ": " + raw.slice(0, 120) : ""}` };
    // Ba'zi xatolar 200 bilan qaytadi: javobda xato belgisi bo'lsa, xato deb hisoblaymiz.
    try {
      const j = raw ? JSON.parse(raw) : null;
      if (j && typeof j === "object" && (j.error || j.status === "error" || j.result === false)) {
        return { ok: false, error: `Moizvonki: ${String(j.error ?? j.message ?? "rad etildi").slice(0, 120)}` };
      }
    } catch {
      // JSON bo'lmasa ham 200 = qabul qilindi
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Moizvonki'ga ulanib bo'lmadi" };
  }
}
