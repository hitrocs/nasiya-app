import Link from "next/link";
import { ArrowLeft, CalendarCheck, TrendingDown, TrendingUp, Trophy } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { fmt, resolveRange, type RangeKey } from "@/lib/format";
import { getClosings, getDailyFlows } from "@/lib/queries";
import { EXPENSE_CATEGORIES, SALES_SERIES, addDays, categoryLabel, computeDay, dayLabel, emptyDay, groupFlows, weekday, ymd, type DayResult } from "@/lib/kassa";
import { BarChart } from "@/components/bar-chart";
import { Donut } from "@/components/donut";
import { RangeFilter } from "@/components/range-filter";
import { ZebraStripes } from "@/components/brand";

const CHIPS: [RangeKey, string][] = [
  ["today", "Bugun"],
  ["yesterday", "Kecha"],
  ["week", "7 kun"],
  ["month", "Shu oy"],
  ["prevmonth", "O'tgan oy"],
];

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
function prettyDay(d: string, withYear = true) {
  const [y, m, dd] = d.split("-").map(Number);
  return `${dd}-${MONTHS[m - 1]}${withYear ? ` ${y}` : ""}`;
}
function periodText(from: string, to: string) {
  if (from === to) return `${prettyDay(from)}, ${weekday(from).toLowerCase()}`;
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${prettyDay(from, !sameYear)} – ${prettyDay(to)}`;
}
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

// Taqqoslash uchun oldingi davr
function previous(key: RangeKey, from: string, to: string): { from: string; to: string; label: string } {
  const n = days(from, to);
  if (key === "month") {
    const [y, m] = from.split("-").map(Number);
    const pFrom = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
    const pEnd = new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
    const pTo = addDays(pFrom, n - 1) < pEnd ? addDays(pFrom, n - 1) : pEnd;
    return { from: pFrom, to: pTo, label: "o'tgan oyning shu kunlariga nisbatan" };
  }
  if (key === "prevmonth") {
    const [y, m] = from.split("-").map(Number);
    return {
      from: new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10),
      to: new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10),
      label: "undan oldingi oyga nisbatan",
    };
  }
  const label = key === "today" ? "kechaga nisbatan" : n === 1 ? "oldingi kunga nisbatan" : `oldingi ${n} kunga nisbatan`;
  return { from: addDays(from, -n), to: addDays(from, -1), label };
}

async function load(from: string, to: string) {
  const [rows, closings] = await Promise.all([getDailyFlows(from, to), getClosings(from, to)]);
  const flows = groupFlows(rows);
  const byDay = new Map(closings.map((c) => [c.day, c]));
  const list: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) list.push(d);
  const results = list.map((d) => computeDay(flows.get(d) ?? emptyDay(d), byDay.get(d)));
  const cats: Record<string, number> = {};
  for (const f of flows.values()) for (const [k, v] of Object.entries(f.outByCategory)) cats[k] = (cats[k] ?? 0) + v;
  return { days: list, results, cats };
}

function totals(rs: DayResult[]) {
  const closed = rs.filter((r) => r.closed);
  const by = { naqd: 0, uzcard: 0, humo: 0, click: 0 };
  for (const r of closed) for (const k of Object.keys(by) as (keyof typeof by)[]) by[k] += r.sales?.[k] ?? 0;
  const sales = closed.reduce((s, r) => s + (r.total ?? 0), 0);
  return {
    closedDays: closed.length,
    sales,
    by,
    avg: closed.length ? Math.round(sales / closed.length) : 0,
    nasiya: rs.reduce((s, r) => s + r.nasiya, 0),
    repaid: rs.reduce((s, r) => s + r.repaid, 0),
    expense: rs.reduce((s, r) => s + r.expense, 0),
    best: closed.reduce<DayResult | null>((b, r) => (!b || (r.total ?? 0) > (b.total ?? 0) ? r : b), null),
  };
}

type SP = { r?: string; from?: string; to?: string };

export default async function DynamicsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireUser();
  const sp = await searchParams;
  const range = resolveRange(sp.r ?? "week", sp.from, sp.to);
  const today = ymd();
  const from = ymd(range.from);
  const toRaw = ymd(new Date(range.to.getTime() - 1));
  const to = toRaw > today ? today : toRaw;
  const single = from === to;
  const prevP = previous(range.key, from, to);

  const [cur, prev] = await Promise.all([load(from, to), load(prevP.from, prevP.to)]);
  const t = totals(cur.results);
  const p = totals(prev.results);
  const pct = (a: number, b: number) => (b > 0 && a > 0 ? Math.round(((a - b) / b) * 100) : null);
  const delta = pct(t.sales, p.sales);
  const short = (d: string) => dayLabel(d).slice(0, 5);
  const n = cur.days.length;
  const debtNet = t.nasiya - t.repaid;
  const catRows = Object.entries(cur.cats).sort((a, b) => b[1] - a[1]);
  const catMax = Math.max(1, ...catRows.map(([, v]) => v));

  return (
    <div>
      <Link href="/kassa" className="mb-3 inline-flex items-center gap-1.5 py-1 text-sm font-medium text-slate-500">
        <ArrowLeft size={18} /> Kassa
      </Link>
      <h1 className="mb-3 text-2xl font-extrabold tracking-tight text-brand">Savdo dinamikasi</h1>

      <RangeFilter rangeKey={sp.r ? range.key : "week"} label={range.label} from={sp.from} to={sp.to} chips={CHIPS} defaultKey="week" />

      {/* Asosiy natija */}
      <div className="mb-3 overflow-hidden rounded-[1.5rem] bg-brand text-white shadow-lg shadow-brand/20">
        <div className="p-5">
          <div className="text-sm font-medium text-brand-100">{periodText(from, to)}</div>
          <div className="mt-2 text-sm text-brand-100">Savdo</div>
          <div className="tabular text-4xl font-extrabold tracking-tight">
            {fmt(t.sales)} <span className="text-lg font-medium text-brand-100">so'm</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            {delta != null ? (
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold ${delta >= 0 ? "bg-white text-brand" : "bg-debt-600 text-white"}`}>
                {delta >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                {delta > 0 ? "+" : ""}
                {delta}% {prevP.label}
              </span>
            ) : (
              <span className="rounded-full bg-white/15 px-2.5 py-1 text-brand-100">Taqqoslash uchun oldingi ma'lumot yo'q</span>
            )}
          </div>
        </div>
        {!single && (
          <div className="grid grid-cols-3 divide-x divide-white/15 border-t border-white/15 text-center">
            <HeroStat icon={<CalendarCheck size={14} />} label="Yopilgan kun" value={`${t.closedDays}/${n}`} />
            <HeroStat label="Kunlik o'rtacha" value={fmt(t.avg)} />
            <HeroStat icon={<Trophy size={14} />} label={t.best ? `Eng yaxshi: ${short(t.best.day)}` : "Eng yaxshi kun"} value={t.best ? fmt(t.best.total ?? 0) : "—"} />
          </div>
        )}
        <ZebraStripes className="h-2.5" />
      </div>

      {t.closedDays < n && (
        <p className="mb-3 rounded-xl bg-accent-50 px-3 py-2 text-xs text-accent-900">
          {single ? "Bu kun yopilmagan: savdo kun yopilgandan keyin hisoblanadi." : `${n - t.closedDays} kun yopilmagan: ular savdoga kirmagan.`}
        </p>
      )}

      {/* Pul qayerdan tushdi */}
      <section className="mb-3 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
        <h2 className="font-semibold text-slate-800">Pul qayerdan tushdi</h2>
        <p className="mb-3 text-xs text-slate-500">To'lov turlari bo'yicha ulush</p>
        <Donut parts={SALES_SERIES.map(([key, label, color]) => ({ key, label, color, value: t.by[key] }))} centerLabel="savdo" />
      </section>

      {/* Kunlik savdo */}
      {!single && (
        <section className="mb-3 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
          <h2 className="font-semibold text-slate-800">Har kuni qancha sotildi</h2>
          <p className="mb-3 text-xs text-slate-500">Har ustun bitta kun. Ustunni bosing: o'sha kun tafsiloti chiqadi. Nuqta: kun yopilmagan.</p>
          <BarChart
            labels={cur.days.map(short)}
            series={SALES_SERIES.map(([key, label, color]) => ({ key, label, color }))}
            values={cur.results.map((r) => (r.sales ? { ...r.sales } : null))}
            emptyHint="Kun yopilmagan"
          />
        </section>
      )}

      {/* Nasiya */}
      <section className="mb-3 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
        <h2 className="mb-3 font-semibold text-slate-800">Nasiya</h2>
        <div className="mb-3 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-debt-50 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-xs text-debt-700">
              <span className="size-2 rounded-full bg-[#e0453f]" /> Nasiyaga berildi
            </div>
            <div className="tabular mt-0.5 text-lg font-extrabold text-debt-600">{fmt(t.nasiya)}</div>
          </div>
          <div className="rounded-xl bg-sky-50 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-xs text-sky-800">
              <span className="size-2 rounded-full bg-[#257de0]" /> Nasiya to'landi
            </div>
            <div className="tabular mt-0.5 text-lg font-extrabold text-[#1c64b8]">{fmt(t.repaid)}</div>
          </div>
        </div>
        <p className={`mb-3 flex items-center gap-1.5 text-sm font-semibold ${debtNet > 0 ? "text-debt-600" : "text-brand-600"}`}>
          {debtNet > 0 ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
          {debtNet > 0 ? `Qarz ${fmt(debtNet)} so'mga oshdi` : debtNet < 0 ? `Qarz ${fmt(-debtNet)} so'mga kamaydi` : "Qarz o'zgarmadi"}
        </p>
        {!single && (
          <BarChart
            labels={cur.days.map(short)}
            mode="group"
            series={[
              { key: "given", label: "Berildi", color: "#e0453f" },
              { key: "repaid", label: "To'landi", color: "#257de0" },
            ]}
            values={cur.results.map((r) => ({ given: r.nasiya, repaid: r.repaid }))}
            height={170}
          />
        )}
      </section>

      {/* Chiqimlar */}
      <section className="mb-3 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-semibold text-slate-800">Chiqimlar</h2>
          <span className="tabular font-bold text-debt-600">−{fmt(t.expense)}</span>
        </div>
        {catRows.length === 0 && <p className="text-sm text-slate-400">Bu davrda chiqim yo'q</p>}
        <div className="space-y-3">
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

      {!single && (
        <details className="mb-4 rounded-2xl border border-slate-200/70 bg-white shadow-sm">
          <summary className="cursor-pointer px-4 py-3 font-semibold text-slate-800">Kunlar jadvali</summary>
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
                      <Link href={`/kassa?r=custom&from=${r.day}`} className="font-medium text-brand">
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
      )}
    </div>
  );
}

function HeroStat({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div className="px-2 py-3">
      <div className="tabular text-[15px] font-bold">{value}</div>
      <div className="flex items-center justify-center gap-1 truncate text-[11px] text-brand-100">
        {icon}
        {label}
      </div>
    </div>
  );
}
