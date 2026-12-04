import { requireSession } from "@/lib/auth";
import { fmt, resolveRange } from "@/lib/format";
import { getCashEntries, getCashStats } from "@/lib/queries";
import { RangeFilter } from "@/components/range-filter";
import { CashActions, CashList } from "@/components/cash-client";
import { Card } from "@/components/ui";

type SP = { r?: string; from?: string; to?: string };

export default async function KassaPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireSession();
  const sp = await searchParams;
  const today = resolveRange("today");
  const range = resolveRange(sp.r, sp.from, sp.to);

  const [t, r, entries] = await Promise.all([
    getCashStats(today.from, today.to),
    range.key === "today" ? null : getCashStats(range.from, range.to),
    getCashEntries(range.from, range.to, 60),
  ]);
  const rs = r ?? t;

  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Chiqimlar / Kassa</h1>

      <div className="mb-3 rounded-[1.5rem] bg-gradient-to-br from-teal-500 to-emerald-600 p-5 text-white shadow-lg shadow-emerald-600/20">
        <div className="text-sm font-medium text-emerald-50">Bugungi savdo (kirim + chiqim)</div>
        <div className="tabular mt-1.5 text-4xl font-bold tracking-tight">
          {fmt(t.inSum + t.outSum)} <span className="text-lg font-medium text-emerald-100">so'm</span>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3">
        <Card>
          <div className="flex justify-between text-sm">
            <span className="font-medium text-emerald-600">Bugungi kirim</span>
            <span className="text-xs text-slate-400">{t.inCnt} ta</span>
          </div>
          <div className="tabular mt-1 text-xl font-bold">{fmt(t.inSum)}</div>
        </Card>
        <Card>
          <div className="flex justify-between text-sm">
            <span className="font-medium text-rose-600">Bugungi chiqim</span>
            <span className="text-xs text-slate-400">{t.outCnt} ta</span>
          </div>
          <div className="tabular mt-1 text-xl font-bold">{fmt(t.outSum)}</div>
        </Card>
      </div>

      <CashActions />
      <RangeFilter basePath="/kassa" range={range} from={sp.from} to={sp.to} />

      <div className="mb-5 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-2xl bg-emerald-50 px-4 py-3">
          <div className="flex justify-between text-emerald-700/80">
            <span>Kirim</span>
            <span className="text-xs">{rs.inCnt} ta</span>
          </div>
          <div className="tabular text-lg font-bold text-emerald-600">+{fmt(rs.inSum)}</div>
        </div>
        <div className="rounded-2xl bg-rose-50 px-4 py-3">
          <div className="flex justify-between text-rose-700/80">
            <span>Chiqim</span>
            <span className="text-xs">{rs.outCnt} ta</span>
          </div>
          <div className="tabular text-lg font-bold text-rose-600">−{fmt(rs.outSum)}</div>
        </div>
      </div>

      <h2 className="mb-2 font-semibold text-slate-700">So'nggi amallar</h2>
      <CashList entries={entries} />
    </div>
  );
}
