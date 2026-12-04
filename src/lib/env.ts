import "server-only";

function read(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

export const env = {
  supabaseUrl: () => read("SUPABASE_URL"),
  serviceKey: () => read("SUPABASE_SERVICE_ROLE_KEY"),
  appPassword: () => read("APP_PASSWORD"),
  sessionSecret: () => read("SESSION_SECRET"),
  shopName: () => read("SHOP_NAME") ?? "Smart Market",
  tgToken: () => read("TELEGRAM_BOT_TOKEN"),
  tgSecret: () => read("TELEGRAM_WEBHOOK_SECRET"),
  tgUsername: () => read("TELEGRAM_BOT_USERNAME"),
  smsUser: () => read("SMSGATE_USERNAME"),
  smsPass: () => read("SMSGATE_PASSWORD"),
  smsDailyLimit: () => {
    const n = Number(read("SMS_DAILY_LIMIT"));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 150;
  },
};

export function configStatus() {
  return {
    database: !!(env.supabaseUrl() && env.serviceKey()),
    login: !!(env.appPassword() && (env.sessionSecret()?.length ?? 0) >= 32),
    telegram: !!(env.tgToken() && env.tgSecret()),
    sms: !!(env.smsUser() && env.smsPass()),
  };
}
