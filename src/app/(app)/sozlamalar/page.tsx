import { CheckCircle2, CircleAlert } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { configStatus, env } from "@/lib/env";
import { fmtDateTime } from "@/lib/format";
import { getRecentNotifications } from "@/lib/queries";
import { SettingsActions } from "@/components/settings-client";
import { Card, Empty } from "@/components/ui";

function Row({ ok, label, hint }: { ok: boolean; label: string; hint: string }) {
  return (
    <div className="flex items-start gap-3 py-2">
      {ok ? <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-emerald-600" /> : <CircleAlert size={20} className="mt-0.5 shrink-0 text-amber-500" />}
      <div>
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-slate-500">{hint}</div>
      </div>
    </div>
  );
}

const STATUS_STYLE: Record<string, string> = {
  sent: "bg-emerald-50 text-emerald-700",
  failed: "bg-rose-50 text-rose-700",
  skipped: "bg-amber-50 text-amber-800",
};
const STATUS_LABEL: Record<string, string> = { sent: "yuborildi", failed: "xato", skipped: "o'tkazildi" };

export default async function SettingsPage() {
  await requireSession();
  const cfg = configStatus();
  let logs: Awaited<ReturnType<typeof getRecentNotifications>> = [];
  let logError = "";
  try {
    logs = await getRecentNotifications(20);
  } catch (e) {
    logError = e instanceof Error ? e.message : "Jurnalni o'qib bo'lmadi";
  }
  const bot = env.tgUsername();

  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Sozlamalar</h1>

      <Card className="mb-3">
        <h2 className="mb-1 font-semibold">Holat</h2>
        <Row ok={cfg.database} label="Ma'lumotlar bazasi" hint="SUPABASE_URL va SUPABASE_SERVICE_ROLE_KEY" />
        <Row ok={cfg.login} label="Kirish himoyasi" hint="APP_PASSWORD va SESSION_SECRET (kamida 32 belgi)" />
        <Row ok={cfg.telegram} label="Telegram bot" hint="TELEGRAM_BOT_TOKEN va TELEGRAM_WEBHOOK_SECRET" />
        <Row ok={cfg.sms} label="SMS shlyuz" hint="SMSGATE_USERNAME va SMSGATE_PASSWORD (Android ilovasi: sms-gate.app)" />
        {bot && (
          <p className="mt-2 text-sm text-slate-500">
            Mijozlar uchun bot: <b>@{bot.replace(/^@/, "")}</b>. Mijozga shu nomni ayting: botga kirib, «Raqamni yuborish» tugmasini bossa, ulanadi.
          </p>
        )}
      </Card>

      <SettingsActions telegramReady={cfg.telegram} smsReady={cfg.sms} />

      <h2 className="mb-2 mt-6 font-semibold text-slate-700">So'nggi xabarnomalar</h2>
      {logError && <p className="mb-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{logError}</p>}
      <div className="space-y-2">
        {logs.map((l) => (
          <div key={l.id} className="rounded-2xl border border-slate-200/70 bg-white px-4 py-3 shadow-sm">
            <div className="mb-1 flex items-center justify-between gap-2 text-xs text-slate-400">
              <span>
                {fmtDateTime(l.created_at)} · {l.channel === "telegram" ? "Telegram" : "SMS"}
              </span>
              <span className={`rounded-full px-2 py-0.5 font-medium ${STATUS_STYLE[l.status] ?? ""}`}>{STATUS_LABEL[l.status] ?? l.status}</span>
            </div>
            <div className="text-sm text-slate-700">{String(l.body).replace(/<[^>]+>/g, "").slice(0, 160)}</div>
            {l.error && <div className="mt-1 text-xs text-rose-600">{l.error}</div>}
          </div>
        ))}
        {logs.length === 0 && !logError && <Empty>Hali xabar yuborilmagan</Empty>}
      </div>
    </div>
  );
}
