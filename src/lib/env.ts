import "server-only";
import { createHmac } from "node:crypto";

function read(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

export const env = {
  supabaseUrl: () => read("SUPABASE_URL"),
  serviceKey: () => read("SUPABASE_SERVICE_ROLE_KEY"),
  appPassword: () => read("APP_PASSWORD"),
  sessionSecret: () => read("SESSION_SECRET"),
  shopName: () => read("SHOP_NAME") ?? "BESHCHINOR",
  tgToken: () => read("TELEGRAM_BOT_TOKEN"),
  // Alohida berilmasa, tokendan hosil qilinadi (Telegram webhook sarlavhasi uchun).
  tgSecret: () => {
    const explicit = read("TELEGRAM_WEBHOOK_SECRET");
    if (explicit) return explicit;
    const t = read("TELEGRAM_BOT_TOKEN");
    return t ? createHmac("sha256", t).update("beshchinor-webhook-v1").digest("hex") : undefined;
  },
  tgUsername: () => read("TELEGRAM_BOT_USERNAME"),
  // Saytning ochiq manzili (Mini App va webhook uchun)
  appUrl: () => {
    const explicit = read("APP_URL");
    if (explicit) return explicit.replace(/\/$/, "");
    const v = read("VERCEL_PROJECT_PRODUCTION_URL");
    return v ? `https://${v}` : undefined;
  },
  shopPhone: () => read("SHOP_PHONE"),
  // Kunlik hisobot yuboriladigan guruh/kanal (masalan -100...). Bot u yerda a'zo bo'lishi kerak.
  reportChatId: () => {
    const v = read("REPORT_CHAT_ID");
    return v && /^-?\d+$/.test(v) ? Number(v) : undefined;
  },
  shopAddress: () => read("SHOP_ADDRESS"),
  shopHours: () => read("SHOP_HOURS"),
  mzDomain: () => read("MOIZVONKI_DOMAIN"),
  mzUser: () => read("MOIZVONKI_EMAIL"),
  mzKey: () => read("MOIZVONKI_API_KEY"),
  // Ovozli kiritish (OpenAI). Kalit faqat Vercel sozlamalarida turadi, kodga yozilmaydi.
  openaiKey: () => read("OPENAI_API_KEY"),
  transcribeModel: () => read("OPENAI_TRANSCRIBE_MODEL") ?? "gpt-transcribe",
  voiceDailyLimit: () => {
    const n = Number(read("VOICE_DAILY_LIMIT"));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 300;
  },
  smsDailyLimit: () => {
    const n = Number(read("SMS_DAILY_LIMIT"));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 150;
  },
};

export function configStatus() {
  return {
    database: !!(env.supabaseUrl() && env.serviceKey()),
    login: (env.sessionSecret()?.length ?? 0) >= 32,
    telegram: !!(env.tgToken() && env.tgSecret()),
    sms: !!(env.mzDomain() && env.mzUser() && env.mzKey()),
    voice: !!env.openaiKey(),
  };
}
