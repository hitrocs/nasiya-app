"use client";

import { useState } from "react";
import { Send, Smartphone } from "lucide-react";
import { installTelegramWebhook, sendTestSms } from "@/app/actions/settings";
import { Button, Card, PhoneInput } from "@/components/ui";
import { useToast } from "@/components/toast";

export function SettingsActions({ telegramReady, smsReady }: { telegramReady: boolean; smsReady: boolean }) {
  const toast = useToast();
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState<"wh" | "sms" | null>(null);

  async function run(kind: "wh" | "sms") {
    setBusy(kind);
    try {
      const r = kind === "wh" ? await installTelegramWebhook() : await sendTestSms(phone);
      toast(r.message, r.ok ? "success" : "error");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Xatolik", "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <Card>
        <div className="mb-1 flex items-center gap-2 font-semibold">
          <Send size={18} className="text-sky-600" /> Telegram bot
        </div>
        <p className="mb-3 text-sm text-slate-500">
          Muhit o'zgaruvchilari kiritilgach, shu tugma botni saytga ulaydi. Sayt manzili o'zgarganda qayta bosing.
        </p>
        <Button tone="ghost" disabled={!telegramReady} loading={busy === "wh"} onClick={() => run("wh")} className="w-full">
          Webhookni o'rnatish
        </Button>
      </Card>
      <Card>
        <div className="mb-1 flex items-center gap-2 font-semibold">
          <Smartphone size={18} className="text-brand-600" /> SMS (Moizvonki)
        </div>
        <p className="mb-3 text-sm text-slate-500">
          SMS do'kon telefonidagi SIM-kartadan ketadi: telefonda Moizvonki ilovasi yoqilgan va internetga ulangan bo'lishi kerak. O'z
          raqamingizga test yuborib tekshiring.
        </p>
        <div className="mb-3">
          <PhoneInput value={phone} onChange={setPhone} />
        </div>
        <Button tone="ghost" disabled={!smsReady} loading={busy === "sms"} onClick={() => run("sms")} className="w-full">
          Test SMS yuborish
        </Button>
      </Card>
    </div>
  );
}
