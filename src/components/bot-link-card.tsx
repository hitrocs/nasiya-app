"use client";

import { useState } from "react";
import { Copy, MessageSquare, QrCode, Send } from "lucide-react";
import { sendBotLinkSms } from "@/app/actions/customers";
import { Button, Modal } from "@/components/ui";
import { useToast } from "@/components/toast";
import { formatCode } from "@/lib/format";

export function BotLinkCard({
  customerId,
  code,
  url,
  qrSvg,
  linked,
  hasPhone,
  botName,
}: {
  customerId: string;
  code: number | null;
  url: string | null;
  qrSvg: string | null;
  linked: boolean;
  hasPhone: boolean;
  botName: string | null;
}) {
  const toast = useToast();
  const [qr, setQr] = useState(false);
  const [busy, setBusy] = useState(false);

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast("Havola nusxalandi", "success");
    } catch {
      toast("Nusxalab bo'lmadi", "error");
    }
  }

  async function sms() {
    setBusy(true);
    try {
      const r = await sendBotLinkSms(customerId);
      toast(r.message, r.ok ? "success" : "error");
    } finally {
      setBusy(false);
    }
  }

  const bot = botName?.replace(/^@/, "");
  return (
    <section className="card p-4">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sky-50 text-sky-600">
          <Send size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold text-ink">Telegram bot</div>
          <div className="text-[13px] text-ink-faint">{linked ? "Xabarlar botga boradi" : "Hali ulanmagan"}</div>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${linked ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-ink-soft"}`}>
          {linked ? "Ulangan ✓" : "Ulanmagan"}
        </span>
      </div>
      <div className="mt-3 flex items-center justify-between rounded-[var(--radius-control)] bg-slate-50 px-3.5 py-2.5">
        <span className="text-[13px] text-ink-soft">Mijoz ID</span>
        <b className="tabular text-[17px] tracking-wide text-ink">{formatCode(code)}</b>
      </div>
      {bot && (
        <p className="mt-2 text-[13px] text-ink-faint">
          Mijoz{" "}
          <a href={`https://t.me/${bot}`} target="_blank" rel="noreferrer" className="font-semibold text-sky-700 underline-offset-2 hover:underline">
            @{bot}
          </a>{" "}
          botiga kirib, shu ID'ni yozsa ham ulanadi.
        </p>
      )}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Button tone="ghost" className="min-h-11 px-2 text-sm" disabled={!qrSvg} onClick={() => setQr(true)}>
          <QrCode size={17} /> QR
        </Button>
        <Button tone="ghost" className="min-h-11 px-2 text-sm" disabled={!url} onClick={copy}>
          <Copy size={17} /> Havola
        </Button>
        <Button tone="ghost" className="min-h-11 px-2 text-sm" disabled={!url || !hasPhone} loading={busy} onClick={sms}>
          <MessageSquare size={17} /> SMS
        </Button>
      </div>

      {qr && qrSvg && (
        <Modal title="Botga ulanish" onClose={() => setQr(false)}>
          <p className="mb-3 text-center text-sm text-slate-600">Mijoz telefon kamerasi bilan skanerlasin</p>
          <div className="mx-auto mb-3 w-64 rounded-[var(--radius-card)] border-4 border-brand p-3" dangerouslySetInnerHTML={{ __html: qrSvg }} />
          <p className="mb-4 text-center text-sm">
            Mijoz ID: <b className="tabular">{formatCode(code)}</b>
          </p>
          <Button tone="soft" className="w-full" onClick={copy}>
            <Copy size={17} /> Havolani nusxalash
          </Button>
        </Modal>
      )}
    </section>
  );
}
