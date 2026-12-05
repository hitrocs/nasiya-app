import Link from "next/link";
import { ArrowUpRight, BarChart3, ChevronRight, HandCoins, Info, ShoppingBag } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { fmt, resolveRange, type RangeKey } from "@/lib/format";
import { getCashEntries, getClosings, getDailyFlows } from "@/lib/queries";
import { SALES_SERIES, SALE_CATEGORY, addDays, computeDay, dayLabel, emptyDay, groupFlows, isYmd, weekday, ymd } from "@/lib/kassa";
import { CashList, KassaActions } from "@/components/cash-client";
import { Donut } from "@/components/donut";
import { RangeFilter } from "@/components/range-filter";

const CHIPS: [RangeKey, string][] = [
  ["today", "Bugun"],
  ["yesterday", "Kecha"],
  ["week", "7 kun"],
  ["month", "Shu oy"],
  ["prevmonth", "O'tgan oy"],
];

type SP = { r?: string; from?: string; to?: string; d?: string };

export default async function KassaPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireUser();
  const sp = await searchParams;
  const today = ymd();
  // Eski havolalar: ?d=YYYY-MM-DD -> bitta kun
  const legacy = isYmd(sp.d) && sp.d < today ? sp.d : null;
  const range = legacy ? resolveRange("custom", legacy) : resolveRange(sp.r, sp.from, sp.to);
  const fromDay = [ymd(range.from), addDays(today, -400)].sort()[1]; // ko'pi bilan ~13 oy
  const toRaw = ymd(new Date(range.to.getTime() - 1));
  const toDay = toRaw > today ? today : toRaw;
  const single = fromDay === toDay;
  const day = toDay; // bitta kun tanlanganda shu kun
  const isToday = single && day === today;

  const [rows, closings, entries] = await Promise.all([
    getDailyFlows(fromDay, toDay),
    getClosings(fromDay, toDay),
    getCashEntries(range.from, new Date(`${addDays(toDay, 1)}T00:00:00+05:00`), 1000),
  ]);
  const grouped = groupFlows(rows);
  const byDay = new Map(closings.map((c) => [c.day, c]));
  const days: string[] = [];
  for (let x = fromDay; x <= toDay; x = addDays(x, 1)) days.push(x);
  const results = days.map((x) => computeDay(grouped.get(x) ?? emptyDay(x), byDay.get(x)));

  // Davr bo'yicha jamlanma
  const closed = results.filter((x) => x.closed);
  const by = { naqd: 0, uzcard: 0, humo: 0, click: 0 };
  for (const x of results) {
    if (x.sales) for (const k of Object.keys(by) as (keyof typeof by)[]) by[k] += x.sales[k];
    else if (single) by.click += x.click; // ochiq kunda Click yig'ilib boradi
  }
  const nasiya = results.reduce((s, x) => s + x.nasiya, 0);
  const repaid = results.reduce((s, x) => s + x.repaid, 0);
  const expense = results.reduce((s, x) => s + x.expense, 0);
  const warnings = results.flatMap((x) => x.warnings.map((w) => (single ? w : `${dayLabel(x.day)}: ${w}`)));

  const r = results[results.length - 1];
  const flows = grouped.get(day) ?? emptyDay(day);
  const closing = byDay.get(day) ?? null;

  const live = entries.filter((e) => !e.deleted || single);
  const outs = live.filter((e) => e.type === "out");
  const clicks = live.filter((e) => e.type === "in" && e.category === SALE_CATEGORY);
  const ins = live.filter((e) => e.type === "in" && e.category !== SALE_CATEGORY);

  const title = isToday ? "Bugungi hisobot" : single ? `${dayLabel(day)} hisoboti` : `${range.label} hisoboti`;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold tracking-tight text-brand">Kassa</h1>
        <Link
          href="/kassa/dinamika"
          className="flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-brand shadow-sm"
        >
          <BarChart3 size={17} /> Dinamika
        </Link>
      </div>

      <RangeFilter
        rangeKey={legacy ? "custom" : range.key}
        label={single ? `${dayLabel(day)}, ${weekday(day).toLowerCase()}` : range.label}
        from={legacy ?? sp.from}
        to={sp.to}
        chips={CHIPS}
      />

      <div className="mb-3 space-y-2">
        <Stat icon={<ShoppingBag size={20} />} label="Nasiyaga berildi" value={fmt(nasiya)} cls="bg-debt-50 text-debt-700" />
        <Stat icon={<HandCoins size={20} />} label="Nasiya to'landi" value={fmt(repaid)} cls="bg-brand-50 text-brand-700" />
        <Stat icon={<ArrowUpRight size={20} />} label="Chiqim" value={(expense ? "−" : "") + fmt(expense)} cls="bg-accent-50 text-accent-900" />
      </div>

      {single && <KassaActions day={day} isToday={isToday} flows={flows} closing={closing} />}

      {/* Hisobot */}
      <section className="mb-3 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-800">{title}</h2>
          {single ? (
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.closed ? "bg-brand-50 text-brand-700" : "bg-accent-50 text-accent-800"}`}>
              {r.closed ? `Yopilgan · ${closing?.updated_by ?? closing?.closed_by ?? ""}` : "Kun ochiq"}
            </span>
          ) : (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
              {closed.length}/{days.length} kun yopilgan
            </span>
          )}
        </div>
        <Donut
          parts={SALES_SERIES.map(([key, label, color]) => ({ key, label, color, value: by[key] }))}
          centerLabel={single && !r.closed ? "hozircha" : "jami savdo"}
          empty="hali yo'q"
        />
        {single && !r.closed && <p className="mt-3 text-xs text-slate-500">Naqd, Uzcard va Humo kun yopilganda qo'shiladi. Click kun davomida yig'ilib boradi.</p>}
        {!single && closed.length < days.length && (
          <p className="mt-3 text-xs text-slate-500">Savdo faqat yopilgan kunlar bo'yicha. Yopilmagan kunlar: {days.length - closed.length} ta.</p>
        )}
        {warnings.map((w) => (
          <p key={w} className="mt-3 rounded-lg bg-debt-50 px-3 py-2 text-xs font-medium text-debt-700">
            {w}
          </p>
        ))}
      </section>

      {single && r.closed && closing && (
        <div className="mb-4 rounded-2xl border border-slate-200/70 bg-white p-4 text-sm shadow-sm">
          <div className="mb-2 font-semibold text-slate-700">Naqd hisobi</div>
          <Line label="Kun oxirida kassada (sanaldi)" value={closing.closing_cash} />
          {flows.out.naqd > 0 && <Line label="+ Kun davomida naqd chiqim" value={flows.out.naqd} />}
          {flows.inc.naqd > 0 && <Line label="− Boshqa kirim (naqd)" value={flows.inc.naqd} />}
          <Line label="Naqd savdo" value={r.sales?.naqd ?? 0} strong />
          {closing.note && <p className="mt-2 text-xs text-slate-500">Izoh: {closing.note}</p>}
        </div>
      )}

      {/* Davr tanlanganda: kunlar ro'yxati */}
      {!single && (
        <>
          <h2 className="mb-2 font-semibold text-slate-700">Kunlar</h2>
          <div className="mb-5 divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-sm">
            {[...results].reverse().map((x) => (
              <Link
                key={x.day}
                href={`/kassa?r=custom&from=${x.day}`}
                className="flex items-center justify-between gap-3 px-4 py-3 active:bg-slate-50"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-800">{dayLabel(x.day)}</div>
                  <div className="text-xs text-slate-400">{weekday(x.day)}</div>
                </div>
                <div className="flex items-center gap-2">
                  {x.closed ? (
                    <span className="tabular font-bold text-slate-900">{fmt(x.total ?? 0)}</span>
                  ) : (
                    <span className="rounded-full bg-accent-50 px-2 py-0.5 text-xs font-semibold text-accent-800">yopilmagan</span>
                  )}
                  <ChevronRight size={16} className="text-slate-300" />
                </div>
              </Link>
            ))}
          </div>
        </>
      )}

      {clicks.length > 0 && (
        <>
          <h2 className="mb-2 flex items-center justify-between font-semibold text-slate-700">
            <span>Click to'lovlar</span>
            <span className="tabular text-sm text-brand-600">+{fmt(clicks.filter((e) => !e.deleted).reduce((s, e) => s + e.amount, 0))}</span>
          </h2>
          <div className="mb-5">
            <CashList entries={clicks} withDate={!single} />
          </div>
        </>
      )}

      <h2 className="mb-2 flex items-center justify-between font-semibold text-slate-700">
        <span>Chiqimlar</span>
        <span className="tabular text-sm text-debt-600">−{fmt(expense)}</span>
      </h2>
      <div className="mb-5">
        <CashList entries={outs} withDate={!single} empty={single ? "Bu kunda chiqim yo'q" : "Bu davrda chiqim yo'q"} />
      </div>

      {ins.length > 0 && (
        <>
          <h2 className="mb-2 font-semibold text-slate-700">Boshqa kirimlar</h2>
          <div className="mb-5">
            <CashList entries={ins} withDate={!single} />
          </div>
        </>
      )}

      <p className="flex gap-2 rounded-2xl bg-slate-50 px-4 py-3 text-xs text-slate-500">
        <Info size={16} className="mt-px shrink-0" />
        <span>
          Savdo = kassaga tushgan pul: <b>Naqd + Uzcard + Humo + Click</b>. Har kun 0 dan hisoblanadi. Kun 22:00 da eslatiladi, 23:00 da yana; 23:30
          gacha yopilmasa hisobot savdosiz ketadi.
        </span>
      </p>
    </div>
  );
}

function Stat({ icon, label, value, cls }: { icon: React.ReactNode; label: string; value: string; cls: string }) {
  return (
    <div className={`flex items-center gap-3 rounded-2xl px-4 py-3.5 ${cls}`}>
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/70">{icon}</span>
      <span className="flex-1 text-[15px] font-semibold">{label}</span>
      <span className="tabular whitespace-nowrap text-xl font-extrabold">
        {value} <span className="text-sm font-semibold opacity-70">so'm</span>
      </span>
    </div>
  );
}

function Line({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={`flex justify-between py-0.5 ${strong ? "mt-1 border-t border-slate-100 pt-1.5 font-bold" : ""}`}>
      <span className="text-slate-600">{label}</span>
      <span className="tabular">{fmt(value)}</span>
    </div>
  );
}
