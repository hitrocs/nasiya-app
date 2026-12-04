import "server-only";
import { env } from "@/lib/env";

// SMS Gateway for Android (sms-gate.app). Telefon SIM-kartasidan yuboriladi, kompaniya shart emas.
const BASE = "https://api.sms-gate.app/3rdparty/v1";

export interface SmsResult {
  ok: boolean;
  error?: string;
}

export async function sendSms(phoneE164: string, text: string): Promise<SmsResult> {
  const user = env.smsUser();
  const pass = env.smsPass();
  if (!user || !pass) return { ok: false, error: "SMS shlyuz sozlanmagan" };
  try {
    const res = await fetch(`${BASE}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Basic " + Buffer.from(`${user}:${pass}`).toString("base64"),
      },
      body: JSON.stringify({ textMessage: { text }, phoneNumbers: [phoneE164] }),
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (res.ok) return { ok: true };
    const t = await res.text().catch(() => "");
    return { ok: false, error: `SMS shlyuz javobi ${res.status}${t ? ": " + t.slice(0, 120) : ""}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "SMS shlyuzga ulanib bo'lmadi" };
  }
}
