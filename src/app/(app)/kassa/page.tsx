import { requireUser } from "@/lib/auth";
import { fmt, resolveRange } from "@/lib/format";
import { getCashEntries, getCashStats } from "@/lib/queries";
import { RangeFilter } from "@/components/range-filter";
import { CashActions, CashList } from "@/components/cash-client";
import { Card } from "@/components/ui";
import { ZebraStripes } from "@/components/brand";

type SP = { r?: string; from?: string; to?: string };

export default async function KassaPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const isAdmin = user.role === "admin";
  const sp = await searchParams;
  const today = resolveRange("today");
  // Xodim faqat bugungi kassani ko'radi; o'tgan davrlar adminga.
  const range = isAdmin ? resolveRange(sp.r, sp.from, sp.to) : today;

  const [t, r, entries] = await Promise.all([
    getCashStats(today.from, today.to),
    range.key === "today" ? null : getCashStats(range.from, range.to),
    getCashEntries(range.from, range.to, 60),
  ]);
  const rs = r ?? t;

  return (
    <div>
      <h1 className="mb-4 text-2xl font-extrabold tracking-tight text-brand">Chiqimlar / Kassa</h1>

      <div className="mb-3 overflow-hidden rounded-[1.5rem] bg-brand text-white shadow-lg shadow-brand/20">
        <div className="p-5">
          <div className="text-sm font-medium text-brand-100">Bugungi savdo (kirim + chiqim)</div>
          <div className="tabular mt-1.5 text-4xl font-extrabold tracking-tight">
            {fmt(t.inSum + t.outSum)} <span className="text-lg font-medium text-brand-100">so'm</span>
          </div>
        </div>
        <ZebraStripes className="h-2.5" />
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3">
        <Card>
          <div className="flex justify-between text-sm">
            <span className="font-medium text-brand-600">Bugungi kirim</span>
            <span className="text-xs text-slate-400">{t.inCnt} ta</span>
          </div>
          <div className="tabular mt-1 text-xl font-bold">{fmt(t.inSum)}</div>
        </Card>
        <Card>
          <div className="flex justify-between text-sm">
            <span className="font-medium text-debt-600">Bugungi chiqim</span>
            <span className="text-xs text-slate-400">{t.outCnt} ta</span>
          </div>
          <div className="tabular mt-1 text-xl font-bold">{fmt(t.outSum)}</div>
        </Card>
      </div>

      <CashActions />
      {isAdmin && <RangeFilter basePath="/kassa" range={range} from={sp.from} to={sp.to} />}

      <div className="mb-5 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-2xl bg-brand-50 px-4 py-3">
          <div className="flex justify-between text-brand-700/80">
            <span>Kirim</span>
            <span className="text-xs">{rs.inCnt} ta</span>
          </div>
          <div className="tabular text-lg font-bold text-brand-600">+{fmt(rs.inSum)}</div>
        </div>
        <div className="rounded-2xl bg-debt-50 px-4 py-3">
          <div className="flex justify-between text-debt-700/80">
            <span>Chiqim</span>
            <span className="text-xs">{rs.outCnt} ta</span>
          </div>
          <div className="tabular text-lg font-bold text-debt-600">−{fmt(rs.outSum)}</div>
        </div>
      </div>

      <h2 className="mb-2 font-semibold text-slate-700">So'nggi amallar</h2>
      <CashList entries={entries} />
    </div>
  );
}
