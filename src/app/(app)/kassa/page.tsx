import Link from "next/link";
import { BarChart3, ChevronLeft, ChevronRight, Info } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { fmt } from "@/lib/format";
import { getCashEntries, getClosing, getDailyFlows } from "@/lib/queries";
import { SALE_CATEGORY, addDays, computeDay, dayLabel, emptyDay, groupFlows, isYmd, weekday, ymd } from "@/lib/kassa";
import { CashList, KassaActions } from "@/components/cash-client";
import { SalesBreakdown } from "@/components/sales-breakdown";
import { ZebraStripes } from "@/components/brand";

export default async function KassaPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  await requireUser();
  const { d } = await searchParams;
  const today = ymd();
  const day = isYmd(d) && d <= today ? d : today;
  const isToday = day === today;
  const from = new Date(`${day}T00:00:00+05:00`);
  const to = new Date(from.getTime() + 86_400_000);

  const [rows, closing, entries] = await Promise.all([getDailyFlows(day, day), getClosing(day), getCashEntries(from, to, 300)]);
  const flows = groupFlows(rows).get(day) ?? emptyDay(day);
  const r = computeDay(flows, closing);
  const outs = entries.filter((e) => e.type === "out");
  const clicks = entries.filter((e) => e.type === "in" && e.category === SALE_CATEGORY);
  const ins = entries.filter((e) => e.type === "in" && e.category !== SALE_CATEGORY);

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
          <div className="text-sm font-medium text-brand-100">Kunlik savdo</div>
          {r.closed ? (
            <div className="tabular mt-1 text-4xl font-extrabold tracking-tight">
              {fmt(r.total ?? 0)} <span className="text-lg font-medium text-brand-100">so'm</span>
            </div>
          ) : (
            <div className="mt-1 text-2xl font-extrabold">Kun yopilmagan</div>
          )}
          <div className="mt-1 text-xs text-brand-100">
            {r.closed
              ? `Naqd + Uzcard + Humo + Click · yopdi: ${closing?.updated_by ?? closing?.closed_by ?? "—"}`
              : `Hozircha Click: ${fmt(r.click)} so'm. Kun oxirida kassadagi naqdni sanab, terminal jamilarini kiriting`}
          </div>
        </div>
        <ZebraStripes className="h-2.5" />
      </div>

      {r.closed && r.sales && (
        <div className="mb-3 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
          <SalesBreakdown sales={r.sales} />
          {r.repaid > 0 && (
            <p className="mt-3 text-xs text-slate-500">Shu summa ichida nasiya to'lovlari ham bor: {fmt(r.repaid)} so'm.</p>
          )}
          {r.warnings.map((w) => (
            <p key={w} className="mt-3 rounded-lg bg-debt-50 px-3 py-2 text-xs font-medium text-debt-700">
              {w}
            </p>
          ))}
        </div>
      )}

      <div className="mb-4 grid grid-cols-3 gap-2 text-sm">
        <Tile label="Nasiyaga berildi" value={r.nasiya} tone="debt" />
        <Tile label="Nasiya to'landi" value={r.repaid} tone="brand" />
        <Tile label="Chiqim" value={r.expense} tone="debt" sign="−" />
      </div>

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
          Savdo = kassaga tushgan pul: <b>Naqd + Uzcard + Humo + Click</b>. Nasiya to'lovlari shu pul ichida. Nasiyaga berilgan tovar savdoga
          qo'shilmaydi, alohida ko'rsatiladi. Har kun 0 dan hisoblanadi.
        </span>
      </p>
    </div>
  );
}

function Tile({ label, value, tone, sign }: { label: string; value: number; tone: "debt" | "brand"; sign?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200/70 bg-white px-3 py-2.5 shadow-sm">
      <div className="text-[11px] leading-tight text-slate-500">{label}</div>
      <div className={`tabular mt-0.5 font-bold ${tone === "debt" ? "text-debt-600" : "text-brand-600"}`}>
        {value && sign ? sign : ""}
        {fmt(value)}
      </div>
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
