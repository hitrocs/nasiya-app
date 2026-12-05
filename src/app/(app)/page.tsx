import { requireUser } from "@/lib/auth";
import { ZebraStripes } from "@/components/brand";
import { fmt, fmtDate, fmtTime, resolveRange } from "@/lib/format";
import { getAdminOverview, getDebtOverview, getLedgerStats, getRecentCustomerTxns } from "@/lib/queries";
import { OVERDUE_DAYS } from "@/lib/debt";
import { RangeFilter } from "@/components/range-filter";
import { HomeActions } from "@/components/home-actions";
import { Empty } from "@/components/ui";
import { Clock, Users } from "lucide-react";
import Link from "next/link";

type SP = { r?: string; from?: string; to?: string };

export default async function HomePage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireUser(); // admin ham, xodim ham bir xil ko'radi
  const sp = await searchParams;
  const range = resolveRange(sp.r, sp.from, sp.to);
  const [overview, rs, recent, ov] = await Promise.all([
    getDebtOverview(),
    getLedgerStats(range.from, range.to),
    getRecentCustomerTxns(range.from, range.to, 30),
    getAdminOverview().catch(() => null),
  ]);
  // Kartalardan ochiladigan ro'yxat ham shu davr bilan ochiladi
  const keep = range.key === "today" ? "" : `&r=${range.key}${range.key === "custom" ? `&from=${sp.from ?? ""}${sp.to ? `&to=${sp.to}` : ""}` : ""}`;
  const title = range.key === "today" ? "Bugungi" : range.label + ":";

  return (
    <div>
      <h1 className="mb-4 text-2xl font-extrabold tracking-tight text-brand">Bosh sahifa</h1>

      <div className="mb-3 overflow-hidden rounded-[1.5rem] bg-brand text-white shadow-lg shadow-brand/20">
        <div className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-brand-100">Umumiy nasiya (qarzdorlar)</span>
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold">{overview.debtors} ta</span>
          </div>
          <div className="tabular mt-1.5 text-4xl font-extrabold tracking-tight">
            {fmt(overview.totalDebt)} <span className="text-lg font-medium text-brand-100">so'm</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-brand-100">
            {overview.totalCredit > 0 && <span>Haqdorlar: +{fmt(overview.totalCredit)} so'm</span>}
            {ov && ov.overdueCnt > 0 && (
              <Link href="/customers?f=overdue" className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 font-semibold text-white">
                <Clock size={12} /> {OVERDUE_DAYS}+ kun: {ov.overdueCnt} ta · {fmt(ov.overdueSum)}
              </Link>
            )}
          </div>
        </div>
        <ZebraStripes className="h-2.5" />
      </div>

      <HomeActions />

      <RangeFilter rangeKey={range.key} label={range.label} from={sp.from} to={sp.to} />

      <div className="mb-5 grid grid-cols-2 gap-3">
        <Link href={`/amallar?t=debt${keep}`} className="rounded-[var(--radius-card)] border border-slate-200/70 bg-white p-4 shadow-sm active:bg-slate-50">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate font-medium text-debt-600">{title} nasiya</span>
            <span className="shrink-0 text-xs text-slate-400">{rs.debtCnt} ta</span>
          </div>
          <div className="tabular mt-1 text-xl font-bold">{fmt(rs.debtSum)}</div>
        </Link>
        <Link href={`/amallar?t=pay${keep}`} className="rounded-[var(--radius-card)] border border-slate-200/70 bg-white p-4 shadow-sm active:bg-slate-50">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate font-medium text-brand-600">{title} to'lov</span>
            <span className="shrink-0 text-xs text-slate-400">{rs.payCnt} ta</span>
          </div>
          <div className="tabular mt-1 text-xl font-bold">{fmt(rs.paySum)}</div>
        </Link>
      </div>

      <h2 className="mb-2 font-semibold text-slate-700">
        So'nggi amallar {recent.length >= 30 && <span className="text-xs font-normal text-slate-400">(oxirgi 30 tasi)</span>}
      </h2>
      <RecentList recent={recent} />
    </div>
  );
}

type Recent = Awaited<ReturnType<typeof getRecentCustomerTxns>>;

function RecentList({ recent }: { recent: Recent }) {
  return (
      <div className="space-y-2">
        {recent.map((t) => (
          <Link
            key={t.id}
            href={`/customers/${t.customer_id}`}
            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white px-4 py-3 shadow-sm active:bg-slate-50"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className={`grid size-10 shrink-0 place-items-center rounded-full ${t.type === "debt" ? "bg-debt-50 text-debt-600" : "bg-brand-50 text-brand-600"}`}>
                <Users size={18} />
              </div>
              <div className="min-w-0">
                <div className="truncate font-semibold">{t.customerName}</div>
                <div className="truncate text-xs text-slate-400">
                  {fmtDate(t.date)} {fmtTime(t.date)}
                  {t.note ? ` · ${t.note}` : ""}
                  {t.seller_name ? ` · ${t.seller_name}` : ""}
                </div>
              </div>
            </div>
            <div className={`tabular shrink-0 font-bold ${t.type === "debt" ? "text-debt-600" : "text-brand-600"}`}>
              {t.type === "debt" ? "−" : "+"}
              {fmt(t.amount)}
            </div>
          </Link>
        ))}
        {recent.length === 0 && <Empty>Bu davrda amal yo'q</Empty>}
      </div>
  );
}


