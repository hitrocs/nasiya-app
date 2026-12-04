import { requireSession } from "@/lib/auth";
import { fmt, fmtDate, fmtTime, resolveRange } from "@/lib/format";
import { getDebtOverview, getLedgerStats, getRecentCustomerTxns } from "@/lib/queries";
import { RangeFilter } from "@/components/range-filter";
import { HomeActions } from "@/components/home-actions";
import { Card, Empty } from "@/components/ui";
import { Users } from "lucide-react";
import Link from "next/link";

type SP = { r?: string; from?: string; to?: string };

export default async function HomePage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSession();
  const sp = await searchParams;
  const today = resolveRange("today");
  const range = resolveRange(sp.r, sp.from, sp.to);

  const [overview, todayStats, rangeStats, recent] = await Promise.all([
    getDebtOverview(),
    getLedgerStats(today.from, today.to),
    range.key === "today" ? null : getLedgerStats(range.from, range.to),
    getRecentCustomerTxns(range.from, range.to, 30),
  ]);
  const rs = rangeStats ?? todayStats;

  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Bosh sahifa</h1>

      <div className="mb-3 rounded-[1.5rem] bg-gradient-to-br from-rose-500 via-rose-500 to-pink-600 p-5 text-white shadow-lg shadow-rose-500/20">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-rose-100">Umumiy nasiya (qarzdorlar)</span>
          <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium">{overview.debtors} ta</span>
        </div>
        <div className="tabular mt-1.5 text-4xl font-bold tracking-tight">
          {fmt(overview.totalDebt)} <span className="text-lg font-medium text-rose-100">so'm</span>
        </div>
        {overview.totalCredit > 0 && (
          <div className="mt-2 text-xs text-rose-100">Haqdorlar: +{fmt(overview.totalCredit)} so'm</div>
        )}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3">
        <Card>
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-rose-600">Bugungi nasiya</span>
            <span className="text-xs text-slate-400">{todayStats.debtCnt} ta</span>
          </div>
          <div className="tabular mt-1 text-xl font-bold">{fmt(todayStats.debtSum)}</div>
        </Card>
        <Card>
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-emerald-600">Bugungi to'lov</span>
            <span className="text-xs text-slate-400">{todayStats.payCnt} ta</span>
          </div>
          <div className="tabular mt-1 text-xl font-bold">{fmt(todayStats.paySum)}</div>
        </Card>
      </div>

      <HomeActions />

      <RangeFilter basePath="/" range={range} from={sp.from} to={sp.to} />

      <div className="mb-5 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-2xl bg-rose-50 px-4 py-3">
          <div className="flex justify-between text-rose-700/80">
            <span>Nasiya</span>
            <span className="text-xs">{rs.debtCnt} ta</span>
          </div>
          <div className="tabular text-lg font-bold text-rose-600">−{fmt(rs.debtSum)}</div>
        </div>
        <div className="rounded-2xl bg-emerald-50 px-4 py-3">
          <div className="flex justify-between text-emerald-700/80">
            <span>To'lov</span>
            <span className="text-xs">{rs.payCnt} ta</span>
          </div>
          <div className="tabular text-lg font-bold text-emerald-600">+{fmt(rs.paySum)}</div>
        </div>
      </div>

      <h2 className="mb-2 font-semibold text-slate-700">So'nggi amallar</h2>
      <div className="space-y-2">
        {recent.map((t) => (
          <Link
            key={t.id}
            href={`/customers/${t.customer_id}`}
            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white px-4 py-3 shadow-sm active:bg-slate-50"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className={`grid size-10 shrink-0 place-items-center rounded-full ${t.type === "debt" ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-600"}`}>
                <Users size={18} />
              </div>
              <div className="min-w-0">
                <div className="truncate font-semibold">{t.customerName}</div>
                <div className="truncate text-xs text-slate-400">
                  {fmtDate(t.date)} {fmtTime(t.date)}
                  {t.note ? ` · ${t.note}` : ""}
                </div>
              </div>
            </div>
            <div className={`tabular shrink-0 font-bold ${t.type === "debt" ? "text-rose-600" : "text-emerald-600"}`}>
              {t.type === "debt" ? "−" : "+"}
              {fmt(t.amount)}
            </div>
          </Link>
        ))}
        {recent.length === 0 && <Empty>Bu davrda amal yo'q</Empty>}
      </div>
    </div>
  );
}
