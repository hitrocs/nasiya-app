import Link from "next/link";
import { BarChart3, ChevronLeft, ChevronRight, Info } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { fmt } from "@/lib/format";
import { getCashEntries, getClosings, getDailyFlows } from "@/lib/queries";
import { SALES_SERIES, SALE_CATEGORY, addDays, computeDay, dayLabel, emptyDay, groupFlows, isYmd, weekday, ymd } from "@/lib/kassa";
import { CashList, KassaActions } from "@/components/cash-client";
import { Donut } from "@/components/donut";
import { BarChart } from "@/components/bar-chart";
import { ZebraStripes } from "@/components/brand";

export default async function KassaPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  await requireUser();
  const { d } = await searchParams;
  const today = ymd();
  const day = isYmd(d) && d <= today ? d : today;
  const isToday = day === today;
  const from = new Date(`${day}T00:00:00+05:00`);
  const to = new Date(from.getTime() + 86_400_000);
  const weekFrom = addDays(day, -6);

  const [rows, closings, entries] = await Promise.all([getDailyFlows(weekFrom, day), getClosings(weekFrom, day), getCashEntries(from, to, 300)]);
  const grouped = groupFlows(rows);
  const byDay = new Map(closings.map((c) => [c.day, c]));
  const flows = grouped.get(day) ?? emptyDay(day);
  const closing = byDay.get(day) ?? null;
  const r = computeDay(flows, closing);
  const outs = entries.filter((e) => e.type === "out");
  const clicks = entries.filter((e) => e.type === "in" && e.category === SALE_CATEGORY);
  const ins = entries.filter((e) => e.type === "in" && e.category !== SALE_CATEGORY);

  const week: string[] = [];
  for (let x = weekFrom; x <= day; x = addDays(x, 1)) week.push(x);
  const weekResults = week.map((x) => computeDay(grouped.get(x) ?? emptyDay(x), byDay.get(x)));
  const parts = SALES_SERIES.map(([key, label, color]) => ({
    key,
    label,
    color,
    value: r.sales ? r.sales[key] : key === "click" ? r.click : 0,
  }));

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

      {/* Sana */}
      <div className="mb-3 flex items-center justify-between rounded-2xl border border-slate-200/70 bg-white p-1.5 shadow-sm">
        <Link href={`/kassa?d=${addDays(day, -1)}`} aria-label="Oldingi kun" className="rounded-xl p-2.5 text-slate-500 active:bg-slate-100" scroll={false}>
          <ChevronLeft size={20} />
        </Link>
        <div className="text-center">
          <div className="font-bold">{isToday ? "Bugun" : dayLabel(day)}</div>
          <div className="text-xs text-slate-400">
            {weekday(day)}
            {isToday ? ` · ${dayLabel(day)}` : ""}
          </div>
        </div>
        {isToday ? (
          <span className="p-2.5 text-slate-200">
            <ChevronRight size={20} />
          </span>
        ) : (
          <Link href={`/kassa?d=${addDays(day, 1)}`} aria-label="Keyingi kun" className="rounded-xl p-2.5 text-slate-500 active:bg-slate-100" scroll={false}>
            <ChevronRight size={20} />
          </Link>
        )}
      </div>

      {/* Savdo */}
      <div className="mb-3 overflow-hidden rounded-[1.5rem] bg-brand text-white shadow-lg shadow-brand/20">
        <div className="p-5">
          <div className="flex items-center justify-between text-sm font-medium text-brand-100">
            <span>Kunlik savdo</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.closed ? "bg-white/15 text-white" : "bg-accent text-white"}`}>
              {r.closed ? "Kun yopilgan" : "Ochiq"}
            </span>
          </div>
          {r.closed ? (
            <div className="tabular mt-1 text-4xl font-extrabold tracking-tight">
              {fmt(r.total ?? 0)} <span className="text-lg font-medium text-brand-100">so'm</span>
            </div>
          ) : (
            <div className="mt-1 text-2xl font-extrabold">Kun hali yopilmagan</div>
          )}
          <div className="mt-1 text-xs text-brand-100">
            {r.closed
              ? `Yopdi: ${closing?.updated_by ?? closing?.closed_by ?? "—"}`
              : "Kun oxirida kassadagi naqdni sanang, Humo va Uzcard jamini kiriting"}
          </div>
        </div>
        <ZebraStripes className="h-2.5" />
      </div>

      {/* Kunlik hisobot */}
      <section className="mb-3 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
        <h2 className="mb-3 font-semibold text-slate-800">{isToday ? "Bugungi hisobot" : "Kunlik hisobot"}</h2>
        <Donut parts={parts} centerLabel={r.closed ? "jami savdo" : "hozircha"} empty="hali yo'q" />
        {!r.closed && <p className="mt-3 text-xs text-slate-500">Naqd, Uzcard va Humo kun yopilganda qo'shiladi. Click kun davomida yig'ilib boradi.</p>}
        {r.warnings.map((w) => (
          <p key={w} className="mt-3 rounded-lg bg-debt-50 px-3 py-2 text-xs font-medium text-debt-700">
            {w}
          </p>
        ))}
        <div className="mt-4 grid grid-cols-3 divide-x divide-slate-100 rounded-xl bg-slate-50 py-2.5 text-center">
          <Stat label="Nasiyaga berildi" value={fmt(r.nasiya)} tone="text-debt-600" />
          <Stat label="Nasiya to'landi" value={fmt(r.repaid)} tone="text-brand-600" />
          <Stat label="Chiqim" value={(r.expense ? "−" : "") + fmt(r.expense)} tone="text-debt-600" />
        </div>
        {r.repaid > 0 && r.closed && <p className="mt-2 text-[11px] text-slate-400">Nasiya to'lovlari savdo ichida (naqd kassada, karta terminalda).</p>}
      </section>

      {r.closed && closing && (
        <div className="mb-4 rounded-2xl border border-slate-200/70 bg-white p-4 text-sm shadow-sm">
          <div className="mb-2 font-semibold text-slate-700">Naqd hisobi</div>
          <Line label="Kun oxirida kassada (sanaldi)" value={closing.closing_cash} />
          {flows.out.naqd > 0 && <Line label="+ Kun davomida naqd chiqim" value={flows.out.naqd} />}
          {flows.inc.naqd > 0 && <Line label="− Boshqa kirim (naqd)" value={flows.inc.naqd} />}
          <Line label="Naqd savdo" value={r.sales?.naqd ?? 0} strong />
          {closing.note && <p className="mt-2 text-xs text-slate-500">Izoh: {closing.note}</p>}
        </div>
      )}

      <KassaActions day={day} isToday={isToday} flows={flows} closing={closing} />

      {/* So'nggi 7 kun */}
      <section className="mb-5 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
        <Link href="/kassa/dinamika" className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold text-slate-800">So'nggi 7 kun</h2>
          <ChevronRight size={18} className="text-slate-400" />
        </Link>
        <BarChart
          labels={week.map((x) => dayLabel(x).slice(0, 5))}
          series={SALES_SERIES.map(([key, label, color]) => ({ key, label, color }))}
          values={weekResults.map((x) => (x.sales ? { ...x.sales } : null))}
          height={150}
          emptyHint="Yopilgan kun yo'q"
        />
      </section>

      {clicks.length > 0 && (
        <>
          <h2 className="mb-2 flex items-center justify-between font-semibold text-slate-700">
            <span>Click to'lovlar</span>
            <span className="tabular text-sm text-brand-600">+{fmt(flows.sale.click)}</span>
          </h2>
          <div className="mb-5">
            <CashList entries={clicks} />
          </div>
        </>
      )}

      <h2 className="mb-2 flex items-center justify-between font-semibold text-slate-700">
        <span>Chiqimlar</span>
        <span className="tabular text-sm text-debt-600">−{fmt(r.expense)}</span>
      </h2>
      <div className="mb-5">
        <CashList entries={outs} empty="Bu kunda chiqim yo'q" />
      </div>

      {ins.length > 0 && (
        <>
          <h2 className="mb-2 flex items-center justify-between font-semibold text-slate-700">
            <span>Boshqa kirimlar</span>
            <span className="tabular text-sm text-brand-600">+{fmt(r.otherIn)}</span>
          </h2>
          <div className="mb-5">
            <CashList entries={ins} />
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

function Stat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="px-1">
      <div className={`tabular text-[15px] font-bold ${tone}`}>{value}</div>
      <div className="text-[11px] leading-tight text-slate-500">{label}</div>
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
