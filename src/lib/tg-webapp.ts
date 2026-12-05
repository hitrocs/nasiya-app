import { createHmac, timingSafeEqual } from "node:crypto";

// Telegram Mini App initData tekshiruvi (core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app):
// secret = HMAC_SHA256(key="WebAppData", bot_token); hash = hex(HMAC_SHA256(secret, data_check_string)).

export interface TgWebAppUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export type InitDataResult = { ok: true; user: TgWebAppUser; authDate: number } | { ok: false; reason: string };

export function verifyInitData(initData: string, botToken: string, maxAgeSec = 86_400, nowMs = Date.now()): InitDataResult {
  if (!initData || !botToken) return { ok: false, reason: "initData yo'q" };
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return { ok: false, reason: "imzo yo'q" };
  params.delete("hash");

  const check = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(check).digest();
  const given = Buffer.from(hash, "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, reason: "imzo noto'g'ri" };

  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate) || nowMs / 1000 - authDate > maxAgeSec) return { ok: false, reason: "sessiya eskirgan" };

  try {
    const user = JSON.parse(params.get("user") ?? "null") as TgWebAppUser | null;
    if (!user || typeof user.id !== "number") return { ok: false, reason: "foydalanuvchi yo'q" };
    return { ok: true, user, authDate };
  } catch {
    return { ok: false, reason: "foydalanuvchi ma'lumoti buzilgan" };
  }
}

// Testlar uchun: to'g'ri imzolangan initData yasash
export function signInitData(fields: Record<string, string>, botToken: string): string {
  const check = Object.keys(fields)
    .sort()
    .map((k) => `${k}=${fields[k]}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secret).update(check).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}
