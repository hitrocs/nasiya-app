import { requireUser } from "@/lib/auth";
import { ZebraStripes } from "@/components/brand";
import { fmt, fmtDate, fmtTime, resolveRange } from "@/lib/format";
import { getAdminOverview, getDebtOverview, getLedgerStats, getRecentCustomerTxns } from "@/lib/queries";
import { OVERDUE_DAYS } from "@/lib/debt";
import { RangeFilter } from "@/components/range-filter";
import { HomeActions } from "@/components/home-actions";
import { Card, Empty } from "@/components/ui";
import { ChevronRight, Clock, PhoneOff, QrCode, Users } from "lucide-react";
import Link from "next/link";

type SP = { r?: string; from?: string; to?: string };

export default async function HomePage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const today = resolveRange("today");

  // Xodim: tezkor tugmalar va bugungi amallar. Umumiy moliyaviy ko'rsatkichlar faqat adminga.
  if (user.role !== "admin") {
    const [recent, ov] = await Promise.all([getRecentCustomerTxns(today.from, today.to, 40), getAdminOverview().catch(() => null)]);
    return (
      <div>
        <h1 className="mb-1 text-2xl font-extrabold tracking-tight text-brand">Salom, {user.name}</h1>
        <p className="mb-4 text-sm text-ink-soft">Nasiya yozish yoki to'lov qabul qilish uchun tugmani bosing.</p>
        <HomeActions />
        {ov && ov.debtorsNoPhone > 0 && (
          <Link
            href="/customers?f=nophone"
            className="mb-5 flex items-center gap-3 rounded-2xl border border-accent-200 bg-accent-50 px-4 py-3 text-sm text-accent-900"
          >
            <PhoneOff size={20} className="shrink-0" />
            <span className="flex-1">
              <b>{ov.debtorsNoPhone} ta qarzdorda raqam yo'q.</b> Ular do'konga kelsa, telefon raqamini so'rab, kartasiga kiriting.
            </span>
            <ChevronRight size={18} className="shrink-0" />
          </Link>
        )}
        <h2 className="mb-2 font-semibold text-slate-700">Bugungi amallar</h2>
        <RecentList recent={recent} />
      </div>
    );
  }

  const range = resolveRange(sp.r, sp.from, sp.to);
  const [overview, todayStats, rangeStats, recent, ov] = await Promise.all([
    getDebtOverview(),
    getLedgerStats(today.from, today.to),
    range.key === "today" ? null : getLedgerStats(range.from, range.to),
    getRecentCustomerTxns(range.from, range.to, 30),
    getAdminOverview().catch(() => null),
  ]);
  const rs = rangeStats ?? todayStats;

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
          {overview.totalCredit > 0 && (
            <div className="mt-2 text-xs text-brand-100">Haqdorlar: +{fmt(overview.totalCredit)} so'm</div>
          )}
        </div>
        <ZebraStripes className="h-2.5" />
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3">
        <Card>
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-debt-600">Bugungi nasiya</span>
            <span className="text-xs text-slate-400">{todayStats.debtCnt} ta</span>
          </div>
          <div className="tabular mt-1 text-xl font-bold">{fmt(todayStats.debtSum)}</div>
        </Card>
        <Card>
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-brand-600">Bugungi to'lov</span>
            <span className="text-xs text-slate-400">{todayStats.payCnt} ta</span>
          </div>
          <div className="tabular mt-1 text-xl font-bold">{fmt(todayStats.paySum)}</div>
        </Card>
      </div>

      {ov && <ControlCards ov={ov} />}

      <HomeActions />

      <RangeFilter basePath="/" range={range} from={sp.from} to={sp.to} />

      <div className="mb-5 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-2xl bg-debt-50 px-4 py-3">
          <div className="flex justify-between text-debt-700/80">
            <span>Nasiya</span>
            <span className="text-xs">{rs.debtCnt} ta</span>
          </div>
          <div className="tabular text-lg font-bold text-debt-600">−{fmt(rs.debtSum)}</div>
        </div>
        <div className="rounded-2xl bg-brand-50 px-4 py-3">
          <div className="flex justify-between text-brand-700/80">
            <span>To'lov</span>
            <span className="text-xs">{rs.payCnt} ta</span>
          </div>
          <div className="tabular text-lg font-bold text-brand-600">+{fmt(rs.paySum)}</div>
        </div>
      </div>

      <h2 className="mb-2 font-semibold text-slate-700">So'nggi amallar</h2>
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

type Overview = Awaited<ReturnType<typeof getAdminOverview>>;

// Admin: raqam yig'ish va muddati o'tgan qarz
function ControlCards({ ov }: { ov: Overview }) {
  const pct = ov.customers ? Math.round((ov.withPhone / ov.customers) * 100) : 0;
  return (
    <div className="mb-5 grid gap-3 sm:grid-cols-2">
      <Link href="/customers?f=overdue" className="rounded-2xl border border-debt-200 bg-white p-4 shadow-sm active:bg-slate-50">
        <div className="mb-1 flex items-center justify-between text-sm">
          <span className="flex items-center gap-1.5 font-semibold text-debt-700">
            <Clock size={16} /> {OVERDUE_DAYS}+ kun to'lamagan
          </span>
          <span className="text-xs text-slate-400">{ov.overdueCnt} ta</span>
        </div>
        <div className="tabular text-xl font-extrabold text-debt-600">{fmt(ov.overdueSum)} so'm</div>
        <div className="mt-1 text-xs text-slate-500">Ro'yxatni ochish →</div>
      </Link>
      <div className="rounded-2xl border border-line bg-white p-4 shadow-sm">
        <div className="mb-1 flex items-center justify-between text-sm">
          <span className="flex items-center gap-1.5 font-semibold text-brand">
            <PhoneOff size={16} /> Raqam yig'ish
          </span>
          <span className="tabular text-xs text-slate-400">
            {ov.withPhone}/{ov.customers}
          </span>
        </div>
        <div className="mb-2 h-2.5 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(pct, 2)}%` }} />
        </div>
        <div className="flex items-center justify-between text-xs">
          <Link href="/customers?f=nophone" className="font-semibold text-brand">
            Raqami yo'q qarzdorlar: {ov.debtorsNoPhone} →
          </Link>
          <Link href="/qr" className="flex items-center gap-1 text-slate-500">
            <QrCode size={14} /> QR plakat
          </Link>
        </div>
        <div className="mt-1 text-[11px] text-slate-400">Telegram botga ulangan: {ov.tgLinked} ta</div>
      </div>
    </div>
  );
}
