import Link from "next/link";
import { ArrowLeft, Phone, PhoneOff } from "lucide-react";
import { CustomerAvatar } from "@/components/avatar";
import { StatusBadge } from "@/components/status-badge";
import { BotLinkCard } from "@/components/bot-link-card";
import { CustomerActions, CustomerPayButtons, TxnHistory } from "@/components/customer-detail-client";
import { SectionTitle } from "@/components/ui";
import { fmt, fmtDate, isValidPhone, signed } from "@/lib/format";
import type { StatusKey } from "@/lib/status";
import type { CustomerRow, CustomerTxn } from "@/lib/types";

// Mijoz kartasi ko'rinishi: ma'lumotni sahifa yig'adi, bu yerda faqat chiziladi
export interface CustomerViewData {
  c: CustomerRow;
  txns: CustomerTxn[];
  status: StatusKey;
  auto: StatusKey;
  age: number | null;
  level: "ok" | "overdue" | "danger";
  limit: number | null;
  overLimit: boolean;
  botUrl: string | null;
  qrSvg: string | null;
  botName: string | null;
}

export function CustomerView({ c, txns, status, auto, age, level, limit, overLimit, botUrl, qrSvg, botName }: CustomerViewData) {
  const lite = { id: c.id, name: c.name, phone: c.phone, balance: c.balance, tg: c.tg_chat_id != null };
  const hasPhone = isValidPhone(c.phone);
  const tone = c.balance < 0 ? "text-debt-600" : c.balance > 0 ? "text-brand-600" : "text-ink-faint";
  const label = c.balance < 0 ? "Qarzi" : c.balance > 0 ? "Haqi (oldindan to'lagan)" : "Hisob toza";
  const live = txns.filter((t) => !t.deleted).length;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-2">
        <Link href="/customers" className="press -ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-[15px] font-semibold text-ink-soft hover:bg-slate-100">
          <ArrowLeft size={19} /> Mijozlar
        </Link>
        <CustomerActions customer={lite} note={c.note} creditLimit={c.credit_limit} statusInfo={{ override: c.status_override, note: c.status_note, auto }} />
      </div>

      {/* Telefonda: karta, tarix, bot. Kompyuterda: chapda karta va bot, o'ngda tarix */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-8 lg:gap-y-4">
          <section className="card overflow-hidden lg:col-start-1 lg:row-start-1">
            <div className="p-5">
              <div className="flex items-start gap-3.5">
                <CustomerAvatar name={c.name} status={status} tg={c.tg_chat_id != null} size="lg" />
                <div className="min-w-0 flex-1">
                  <h1 className="break-words text-[22px] font-extrabold leading-tight text-ink">{c.name}</h1>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={status} days={age} size="md" />
                    {c.status_override && <span className="text-xs text-ink-faint">qo'lda qo'yilgan</span>}
                  </div>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {hasPhone ? (
                  <a
                    href={`tel:${(c.phone ?? "").replace(/\s/g, "")}`}
                    className="press inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-sm font-semibold text-brand-700 hover:bg-brand-50"
                  >
                    <Phone size={15} /> <span className="tabular">{c.phone}</span>
                  </a>
                ) : (
                  <span className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-accent-50 px-3.5 text-sm font-semibold text-accent-800">
                    <PhoneOff size={15} /> Telefon raqami yo'q
                  </span>
                )}
              </div>

              {c.status_note && (
                <p className="mt-3 rounded-[var(--radius-control)] bg-debt-50 px-3.5 py-2.5 text-sm font-medium text-debt-800">Sabab: {c.status_note}</p>
              )}
              {c.note && <p className="mt-3 text-sm text-ink-soft">{c.note}</p>}

              <div className="mt-5">
                <div className="text-sm font-medium text-ink-soft">{label}</div>
                <div className={`tabular text-[36px] font-extrabold leading-tight tracking-tight ${tone}`}>
                  {c.balance === 0 ? "0" : signed(c.balance)} <span className="text-lg font-semibold text-ink-faint">so'm</span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2">
                <Fact
                  label="Oxirgi to'lov"
                  value={c.last_pay ? fmtDate(c.last_pay).slice(0, 5) : "yo'q"}
                  sub={age != null && c.balance < 0 ? `${age} kun oldin` : c.last_pay ? fmtDate(c.last_pay).slice(6) : undefined}
                  tone={c.balance < 0 ? (level === "danger" ? "danger" : level === "overdue" ? "warn" : undefined) : undefined}
                />
                <Fact
                  label="Limit"
                  value={limit != null ? fmt(limit) : "yo'q"}
                  sub={limit == null ? "belgilanmagan" : overLimit ? "oshgan" : c.credit_limit == null ? "umumiy" : "shaxsiy"}
                  tone={overLimit ? "danger" : undefined}
                />
                <Fact label="Amallar" value={`${fmt(c.txn_count)} ta`} sub={c.first_txn ? `${fmtDate(c.first_txn).slice(0, 5)} dan` : undefined} />
              </div>

              <CustomerPayButtons customer={lite} />
            </div>
          </section>

        <section className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <SectionTitle aside={`${live} ta amal`}>Tarix</SectionTitle>
          <TxnHistory txns={txns} balance={c.balance} />
        </section>

        <div className="lg:col-start-1 lg:row-start-2">
          <BotLinkCard customerId={c.id} code={c.code} url={botUrl} qrSvg={qrSvg} linked={c.tg_chat_id != null} hasPhone={hasPhone} botName={botName} />
        </div>
      </div>
      {/* Telefonda pastdagi tugmalar oxirgi amalni yopib qo'ymasin */}
      <div className="h-16 lg:hidden" />
    </div>
  );
}

function Fact({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "warn" | "danger" }) {
  const cls = tone === "danger" ? "bg-debt-50 text-debt-800" : tone === "warn" ? "bg-accent-50 text-accent-900" : "bg-slate-50 text-ink";
  return (
    <div className={`min-w-0 rounded-[var(--radius-control)] px-3 py-2.5 ${cls}`}>
      <div className="truncate text-xs opacity-75">{label}</div>
      <div className="tabular truncate text-[15px] font-bold">{value}</div>
      {sub && <div className="truncate text-xs opacity-75">{sub}</div>}
    </div>
  );
}
