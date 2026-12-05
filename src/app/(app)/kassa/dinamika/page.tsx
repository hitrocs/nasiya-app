import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { fmt } from "@/lib/format";
import { getClosings, getDailyFlows } from "@/lib/queries";
import { EXPENSE_CATEGORIES, SALES_SERIES, addDays, categoryLabel, computeDay, dayLabel, emptyDay, groupFlows, ymd, type DayResult } from "@/lib/kassa";
import { BarChart } from "@/components/bar-chart";

const RANGES = [
  [7, "7 kun"],
  [30, "30 kun"],
  [90, "90 kun"],
] as const;

async function load(from: string, to: string) {
  const [rows, closings] = await Promise.all([getDailyFlows(from, to), getClosings(from, to)]);
  const flows = groupFlows(rows);
  const byDay = new Map(closings.map((c) => [c.day, c]));
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const results = days.map((d) => computeDay(flows.get(d) ?? emptyDay(d), byDay.get(d)));
  const cats: Record<string, number> = {};
  for (const f of flows.values()) for (const [k, v] of Object.entries(f.outByCategory)) cats[k] = (cats[k] ?? 0) + v;
  return { days, results, cats };
}

function totals(rs: DayResult[]) {
  const closed = rs.filter((r) => r.closed);
  const sales = closed.reduce((s, r) => s + (r.total ?? 0), 0);
  return {
    closedDays: closed.length,
    sales,
    avg: closed.length ? Math.round(sales / closed.length) : 0,
    nasiya: rs.reduce((s, r) => s + r.nasiya, 0),
    repaid: rs.reduce((s, r) => s + r.repaid, 0),
    expense: rs.reduce((s, r) => s + r.expense, 0),
    best: closed.reduce<DayResult | null>((b, r) => (!b || (r.total ?? 0) > (b.total ?? 0) ? r : b), null),
  };
}

export default async function DynamicsPage({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  await requireUser();
  const { n: nRaw } = await searchParams;
  const n = [7, 30, 90].includes(Number(nRaw)) ? Number(nRaw) : 30;
  const to = ymd();
  const from = addDays(to, -(n - 1));
  const [cur, prev] = await Promise.all([load(from, to), load(addDays(from, -n), addDays(from, -1))]);
  const t = totals(cur.results);
  const p = totals(prev.results);
  const change = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
  const short = (d: string) => dayLabel(d).slice(0, 5);

  const salesValues = cur.results.map((r) => (r.sales ? { ...r.sales } : null));
  const debtValues = cur.results.map((r) => ({ given: r.nasiya, repaid: r.repaid }));
  const catRows = Object.entries(cur.cats).sort((a, b) => b[1] - a[1]);
  const catMax = Math.max(1, ...catRows.map(([, v]) => v));

  return (
    <div>
      <Link href="/kassa" className="mb-3 inline-flex items-center gap-1.5 py-1 text-sm font-medium text-slate-500">
        <ArrowLeft size={18} /> Kassa
      </Link>
      <h1 className="mb-3 text-2xl font-extrabold tracking-tight text-brand">Savdo dinamikasi</h1>

      <div className="mb-4 flex gap-2">
        {RANGES.map(([k, label]) => (
          <Link
            key={k}
            href={`/kassa/dinamika?n=${k}`}
            scroll={false}
            className={`rounded-full px-3.5 py-2 text-sm font-medium ${
              n === k ? "bg-brand-600 text-white shadow-sm" : "border border-slate-200 bg-white text-slate-600"
            }`}
          >
            {label}
          </Link>
        ))}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3">
        <Kpi label="Jami savdo" value={t.sales} delta={change(t.sales, p.sales)} note={`${t.closedDays}/${n} kun yopilgan`} />
        <Kpi label="O'rtacha kunlik savdo" value={t.avg} delta={change(t.avg, p.avg)} note={t.best ? `Eng yaxshi: ${short(t.best.day)} · ${fmt(t.best.total ?? 0)}` : "—"} />
        <Kpi label="Nasiya berildi" value={t.nasiya} delta={change(t.nasiya, p.nasiya)} invert note={`To'landi: ${fmt(t.repaid)}`} />
        <Kpi label="Chiqim" value={t.expense} delta={change(t.expense, p.expense)} invert note={catRows[0] ? `Ko'pi: ${categoryLabel(catRows[0][0])}` : "—"} />
      </div>

      <section className="mb-4 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
        <h2 className="mb-1 font-semibold text-slate-800">Kunlik savdo</h2>
        <p className="mb-3 text-xs text-slate-500">Naqd + Uzcard + Humo + Click, faqat yopilgan kunlar. Ustunni bosing yoki ustiga olib boring.</p>
        <BarChart
          labels={cur.days.map(short)}
          series={SALES_SERIES.map(([key, label, color]) => ({ key, label, color }))}
          values={salesValues}
          emptyHint="Kun yopilmagan"
        />
      </section>

      <section className="mb-4 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
        <h2 className="mb-1 font-semibold text-slate-800">Nasiya: berildi va to'landi</h2>
        <p className="mb-3 text-xs text-slate-500">
          {t.nasiya > t.repaid
            ? `Bu davrda qarz ${fmt(t.nasiya - t.repaid)} so'mga oshdi`
            : t.nasiya < t.repaid
              ? `Bu davrda qarz ${fmt(t.repaid - t.nasiya)} so'mga kamaydi`
              : "Qarz o'zgarmadi"}
        </p>
        <BarChart
          labels={cur.days.map(short)}
          mode="group"
          series={[
            { key: "given", label: "Berildi", color: "#e0453f" },
            { key: "repaid", label: "To'landi", color: "#257de0" },
          ]}
          values={debtValues}
          height={180}
        />
      </section>

      <section className="mb-4 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
        <h2 className="mb-3 font-semibold text-slate-800">Chiqimlar turi bo'yicha</h2>
        {catRows.length === 0 && <p className="text-sm text-slate-400">Bu davrda chiqim yo'q</p>}
        <div className="space-y-2.5">
          {catRows.map(([k, v]) => (
            <div key={k || "none"}>
              <div className="mb-1 flex justify-between text-sm">
                <span className="text-slate-600">{categoryLabel(k)}</span>
                <span className="tabular font-semibold">
                  {fmt(v)} <span className="text-xs font-normal text-slate-400">{Math.round((v / Math.max(1, t.expense)) * 100)}%</span>
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100">
                <div className="h-2 rounded-full bg-debt-500" style={{ width: `${(v / catMax) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
        {catRows.some(([k]) => !EXPENSE_CATEGORIES.some(([c]) => c === k)) && (
          <p className="mt-3 text-xs text-slate-400">«Belgilanmagan»: turi tanlanmay yozilgan eski chiqimlar.</p>
        )}
      </section>

      <details className="mb-4 rounded-2xl border border-slate-200/70 bg-white shadow-sm">
        <summary className="cursor-pointer px-4 py-3 font-semibold text-slate-800">Jadval (kunlar bo'yicha)</summary>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-right text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Kun</th>
                <th className="px-3 py-2 font-medium">Savdo</th>
                <th className="px-3 py-2 font-medium">Naqd</th>
                <th className="px-3 py-2 font-medium">Karta</th>
                <th className="px-3 py-2 font-medium">Click</th>
                <th className="px-3 py-2 font-medium">Nasiyaga</th>
                <th className="px-3 py-2 font-medium">To'landi</th>
                <th className="px-3 py-2 font-medium">Chiqim</th>
              </tr>
            </thead>
            <tbody className="tabular divide-y divide-slate-100">
              {[...cur.results].reverse().map((r) => (
                <tr key={r.day}>
                  <td className="px-3 py-1.5 text-left">
                    <Link href={`/kassa?d=${r.day}`} className="font-medium text-brand">
                      {dayLabel(r.day)}
                    </Link>
                  </td>
                  <td className="px-3 py-1.5 font-semibold">{r.closed ? fmt(r.total ?? 0) : <span className="text-slate-300">yopilmagan</span>}</td>
                  <td className="px-3 py-1.5">{r.sales ? fmt(r.sales.naqd) : "—"}</td>
                  <td className="px-3 py-1.5">{r.sales ? fmt(r.sales.humo + r.sales.uzcard) : "—"}</td>
                  <td className="px-3 py-1.5">{fmt(r.click)}</td>
                  <td className="px-3 py-1.5">{fmt(r.nasiya)}</td>
                  <td className="px-3 py-1.5">{fmt(r.repaid)}</td>
                  <td className="px-3 py-1.5">{fmt(r.expense)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function Kpi({ label, value, delta, note, invert }: { label: string; value: number; delta: number | null; note: string; invert?: boolean }) {
  // invert: o'sishi yomon bo'lgan ko'rsatkichlar (nasiya, chiqim)
  const good = delta == null ? null : invert ? delta <= 0 : delta >= 0;
  return (
    <div className="rounded-2xl border border-slate-200/70 bg-white p-3.5 shadow-sm">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="tabular mt-0.5 text-lg font-extrabold">{fmt(value)}</div>
      <div className="mt-0.5 flex items-center justify-between gap-1 text-[11px]">
        <span className="truncate text-slate-400">{note}</span>
        {delta != null && (
          <span className={`shrink-0 font-semibold ${good ? "text-brand-600" : "text-debt-600"}`}>
            {delta > 0 ? "▲" : delta < 0 ? "▼" : "•"} {Math.abs(delta)}%
          </span>
        )}
      </div>
    </div>
  );
}
