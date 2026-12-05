import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Phone } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getCustomer, getCustomerTxns, getDefaultCreditLimit } from "@/lib/queries";
import { ageLevel, debtAgeDays, effectiveLimit } from "@/lib/debt";
import { autoStatus, customerStatus } from "@/lib/status";
import { StatusBadge } from "@/components/status-badge";
import { BotLinkCard } from "@/components/bot-link-card";
import { customerBotUrl } from "@/lib/customer-link";
import { env } from "@/lib/env";
import QRCode from "qrcode";
import { fmt, fmtDate, isValidPhone, signed } from "@/lib/format";
import { CustomerActions, TxnHistory } from "@/components/customer-detail-client";
import { Card } from "@/components/ui";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const [c, txns, defLimit] = await Promise.all([getCustomer(id), getCustomerTxns(id), getDefaultCreditLimit().catch(() => null)]);
  if (!c) notFound();
  const age = debtAgeDays(c);
  const level = ageLevel(age);
  const limit = effectiveLimit(c.credit_limit, defLimit);
  const debt = Math.max(0, -c.balance);
  const overLimit = limit != null && debt > limit;
  const status = customerStatus(c);
  const auto = autoStatus(c);
  const botUrl = c.code ? customerBotUrl(c.code) : null;
  const qrSvg = botUrl
    ? await QRCode.toString(botUrl, { type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: "#04503b", light: "#ffffff" } })
    : null;

  const tone = c.balance < 0 ? "text-debt-600" : c.balance > 0 ? "text-brand-600" : "text-slate-400";
  const label = c.balance < 0 ? "Nasiya (qarzdor)" : c.balance > 0 ? "Haqdor" : "Balans";

  return (
    <div>
      <Link href="/customers" className="mb-4 inline-flex items-center gap-1.5 py-1 text-sm font-medium text-slate-500">
        <ArrowLeft size={18} /> Orqaga
      </Link>

      <Card className="mb-5">
        <div className="grid grid-cols-[1fr_auto] items-start gap-2">
          <div className="min-w-0">
            <h1 className="break-words text-xl font-bold">{c.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <StatusBadge status={status} days={age} size="md" />
              {c.status_override && <span className="text-[11px] text-slate-400">qo'lda qo'yilgan</span>}
            </div>
            {c.status_note && <div className="mt-1 text-xs font-medium text-debt-700">Sabab: {c.status_note}</div>}
            {isValidPhone(c.phone) ? (
              <a href={`tel:${(c.phone ?? "").replace(/\s/g, "")}`} className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700">
                <Phone size={14} /> {c.phone}
              </a>
            ) : (
              <div className="mt-1 text-sm font-medium text-accent-700">Telefon raqami kiritilmagan</div>
            )}
            {c.note && <div className="mt-1 text-sm text-slate-400">{c.note}</div>}
          </div>
          <CustomerActions
            customer={{ id: c.id, name: c.name, phone: c.phone, balance: c.balance, tg: c.tg_chat_id != null }}
            note={c.note}
            creditLimit={c.credit_limit}
            statusInfo={{ override: c.status_override, note: c.status_note, auto }}
          />
        </div>
        <div className="mt-4 border-t border-slate-100 pt-3">
          <span className="text-sm text-slate-500">{label}: </span>
          <span className={`tabular text-2xl font-bold ${tone}`}>{c.balance === 0 ? "0" : signed(c.balance)}</span>
          <span className="text-sm text-slate-400"> so'm</span>
        </div>
        <div className="mt-1 text-xs text-slate-400">Amallar soni: {fmt(c.txn_count)} ta</div>

        {c.balance < 0 && (
          <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div
              className={`rounded-xl px-3 py-2 ${
                level === "danger" ? "bg-debt-50 text-debt-800" : level === "overdue" ? "bg-accent-50 text-accent-800" : "bg-slate-50 text-slate-600"
              }`}
            >
              {c.last_pay ? (
                <>
                  Oxirgi to'lov: <b>{fmtDate(c.last_pay)}</b>
                  {age != null && <> · {age} kun oldin</>}
                </>
              ) : (
                <>
                  Hali to'lamagan{age != null && <> · birinchi nasiyadan <b>{age} kun</b> o'tdi</>}
                </>
              )}
            </div>
            <div className={`rounded-xl px-3 py-2 ${overLimit ? "bg-debt-50 text-debt-800" : "bg-slate-50 text-slate-600"}`}>
              {limit != null ? (
                <>
                  Limit: <b>{fmt(limit)} so'm</b>
                  {c.credit_limit == null && " (umumiy)"}
                  {overLimit && <> · <b>oshgan</b></>}
                </>
              ) : (
                "Limit belgilanmagan"
              )}
            </div>
          </div>
        )}
      </Card>

      <BotLinkCard
        customerId={c.id}
        code={c.code}
        url={botUrl}
        qrSvg={qrSvg}
        linked={c.tg_chat_id != null}
        hasPhone={isValidPhone(c.phone)}
        botName={env.tgUsername() ?? null}
      />

      <h2 className="mb-2 font-semibold text-slate-700">Tarix</h2>
      <TxnHistory txns={txns} />
    </div>
  );
}
