import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { fmt, fmtDate, fmtTime, resolveRange } from "@/lib/format";
import { getRecentCustomerTxns } from "@/lib/queries";
import { RangeFilter } from "@/components/range-filter";
import { Empty } from "@/components/ui";

type SP = { t?: string; r?: string; from?: string; to?: string };

// Nasiyalar yoki to'lovlar ro'yxati (bosh sahifadagi kartalardan ochiladi)
export default async function TxnListPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireUser();
  const sp = await searchParams;
  const type = sp.t === "pay" ? "pay" : "debt";
  const range = resolveRange(sp.r, sp.from, sp.to);
  const txns = await getRecentCustomerTxns(range.from, range.to, 1000, type);
  const total = txns.reduce((s, t) => s + t.amount, 0);
  const isDebt = type === "debt";

  const byDay = new Map<string, typeof txns>();
  for (const t of txns) {
    const k = fmtDate(t.date);
    byDay.set(k, [...(byDay.get(k) ?? []), t]);
  }

  const tab = (on: boolean) =>
    `flex-1 rounded-full py-2 text-center text-sm font-semibold ${on ? "bg-white text-brand shadow-sm" : "text-slate-500"}`;
  const keepR = sp.r ? `&r=${encodeURIComponent(sp.r)}${sp.from ? `&from=${sp.from}` : ""}${sp.to ? `&to=${sp.to}` : ""}` : "";

  return (
    <div>
      <Link href="/" className="mb-3 inline-flex items-center gap-1.5 py-1 text-sm font-medium text-slate-500">
        <ArrowLeft size={18} /> Bosh sahifa
      </Link>
      <h1 className="mb-3 text-2xl font-extrabold tracking-tight text-brand">{isDebt ? "Nasiyalar" : "To'lovlar"}</h1>

      <div className="mb-3 flex gap-1 rounded-full bg-slate-100 p-1">
        <Link href={`/amallar?t=debt${keepR}`} className={tab(isDebt)} scroll={false}>
          Nasiya
        </Link>
        <Link href={`/amallar?t=pay${keepR}`} className={tab(!isDebt)} scroll={false}>
          To'lov
        </Link>
      </div>

      <RangeFilter rangeKey={range.key} label={range.label} from={sp.from} to={sp.to} keep={{ t: type }} />

      <div className={`mb-4 rounded-2xl px-4 py-3 ${isDebt ? "bg-debt-50" : "bg-brand-50"}`}>
        <div className={`flex justify-between text-sm ${isDebt ? "text-debt-700/80" : "text-brand-700/80"}`}>
          <span>
            {range.label}: {isDebt ? "nasiya" : "to'lov"}
          </span>
          <span>{txns.length} ta</span>
        </div>
        <div className={`tabular text-2xl font-extrabold ${isDebt ? "text-debt-600" : "text-brand-600"}`}>
          {isDebt ? "−" : "+"}
          {fmt(total)} so'm
        </div>
      </div>

      <div className="space-y-4">
        {[...byDay.entries()].map(([day, items]) => (
          <div key={day}>
            <div className="mb-1.5 flex justify-between px-1 text-xs font-semibold text-slate-400">
              <span>{day}</span>
              <span className="tabular">
                {items.length} ta · {fmt(items.reduce((s, t) => s + t.amount, 0))}
              </span>
            </div>
            <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-sm">
              {items.map((t) => (
                <Link key={t.id} href={`/customers/${t.customer_id}`} className="flex items-center justify-between gap-3 px-4 py-3 active:bg-slate-50">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{t.customerName}</div>
                    <div className="truncate text-xs text-slate-400">
                      {fmtTime(t.date)}
                      {t.note ? ` · ${t.note}` : ""}
                      {t.seller_name ? ` · ${t.seller_name}` : t.created_by ? ` · ${t.created_by}` : ""}
                    </div>
                  </div>
                  <div className={`tabular shrink-0 font-bold ${isDebt ? "text-debt-600" : "text-brand-600"}`}>
                    {isDebt ? "−" : "+"}
                    {fmt(t.amount)}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        ))}
        {txns.length === 0 && <Empty>Bu davrda {isDebt ? "nasiya" : "to'lov"} yo'q</Empty>}
        {txns.length >= 1000 && <p className="text-center text-xs text-slate-400">Oxirgi 1000 tasi ko'rsatildi</p>}
      </div>
    </div>
  );
}
