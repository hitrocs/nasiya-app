"use client";

import { useState } from "react";
import { BarChart3, Send, ShieldAlert } from "lucide-react";
import { getReportLink, sendReportNow, setDefaultCreditLimit, unlinkReport } from "@/app/actions/settings";
import { AmountInput, Button, Card } from "@/components/ui";
import { useToast } from "@/components/toast";

type Res = { ok: boolean; message: string };

export function ReportSettings({ linked, group, defaultLimit }: { linked: boolean; group: boolean; defaultLimit: number | null }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [limit, setLimit] = useState(defaultLimit ? String(defaultLimit) : "");

  async function run(key: string, fn: () => Promise<Res>) {
    setBusy(key);
    try {
      const r = await fn();
      if (r.message) toast(r.message, r.ok ? "success" : "error");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Xatolik", "error");
    } finally {
      setBusy(null);
    }
  }

  async function link() {
    setBusy("link");
    try {
      const r = await getReportLink();
      if (r.ok && r.url) window.open(r.url, "_blank");
      else toast(r.message, "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mb-3 space-y-3">
      <Card>
        <div className="mb-1 flex items-center gap-2 font-semibold">
          <BarChart3 size={18} className="text-brand" /> Kunlik hisobot
        </div>
        <p className="mb-3 text-sm text-slate-500">
          Kun yopilganda darhol keladi (yopilmasa 23:30 da, savdosiz). 22:00 va 23:00 da guruhga kunni yopish eslatmasi boradi. Hisobotda: nasiya, to'lov, kassa, xodimlar, muddati o'tgan qarzlar.
        </p>
        {group && <div className="mb-2 rounded-xl bg-brand-50 px-3 py-2 text-sm text-brand-800">✓ Jamoa guruhiga yuboriladi</div>}
        <div className={`mb-3 rounded-xl px-3 py-2 text-sm ${linked ? "bg-brand-50 text-brand-800" : "bg-slate-50 text-slate-600"}`}>
          {linked ? "✓ Shaxsiy Telegramingizga ham keladi" : "Shaxsiy Telegramingizga ham kelsin desangiz, «Telegramga ulash» ni bosing"}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {linked ? (
            <Button tone="ghost" loading={busy === "unlink"} onClick={() => run("unlink", unlinkReport)}>
              Uzish
            </Button>
          ) : (
            <Button loading={busy === "link"} onClick={link}>
              <Send size={17} /> Telegramga ulash
            </Button>
          )}
          <Button tone="ghost" disabled={!linked && !group} loading={busy === "now"} onClick={() => run("now", sendReportNow)}>
            Hozir yuborib ko'rish
          </Button>
        </div>
      </Card>

      <Card>
        <div className="mb-1 flex items-center gap-2 font-semibold">
          <ShieldAlert size={18} className="text-debt-600" /> Umumiy nasiya limiti
        </div>
        <p className="mb-3 text-sm text-slate-500">
          Mijozning qarzi shundan oshadigan bo'lsa, sotuvchiga ogohlantirish chiqadi. Alohida mijozga boshqa limitni uning kartasida qo'yish mumkin.
          Bo'sh = cheklanmagan.
        </p>
        <div className="mb-3">
          <AmountInput value={limit} onChange={setLimit} />
        </div>
        <Button
          tone="ghost"
          loading={busy === "limit"}
          className="w-full"
          onClick={() => run("limit", () => setDefaultCreditLimit(limit ? parseInt(limit, 10) : null))}
        >
          Saqlash
        </Button>
      </Card>
    </div>
  );
}
