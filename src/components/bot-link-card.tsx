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

  return (
    <div className="mb-5 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <Send size={17} className="text-sky-600" /> Telegram bot
        </div>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${linked ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-500"}`}>
          {linked ? "Ulangan ✓" : "Ulanmagan"}
        </span>
      </div>
      <div className="mb-3 text-sm text-slate-600">
        Mijoz ID: <b className="tabular text-slate-900">{formatCode(code)}</b>
      </div>
      {botName && (
        <p className="-mt-2 mb-3 text-xs text-slate-500">
          Mijoz Telegramda{" "}
          <a href={`https://t.me/${botName.replace(/^@/, "")}`} target="_blank" rel="noreferrer" className="font-semibold text-sky-600">
            @{botName.replace(/^@/, "")}
          </a>{" "}
          botiga kirib, shu ID raqamni yozsa ham ulanadi.
        </p>
      )}
      <div className="grid grid-cols-3 gap-2">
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
          <div className="mx-auto mb-3 w-64 rounded-2xl border-4 border-brand p-3" dangerouslySetInnerHTML={{ __html: qrSvg }} />
          <p className="mb-4 text-center text-sm">
            Mijoz ID: <b className="tabular">{formatCode(code)}</b>
          </p>
          <Button tone="soft" className="w-full" onClick={copy}>
            <Copy size={17} /> Havolani nusxalash
          </Button>
        </Modal>
      )}
    </div>
  );
}
