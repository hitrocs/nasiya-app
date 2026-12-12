import Link from "next/link";
import { ArrowUpRight, ChevronRight, Clock, HandCoins, ShoppingBag } from "lucide-react";
import { ZebraStripes } from "@/components/brand";
import { fmt, fmtDate, fmtTime, type RangeKey } from "@/lib/format";
import { OVERDUE_DAYS } from "@/lib/debt";
import { RangeFilter } from "@/components/range-filter";
import { HomeActions } from "@/components/home-actions";
import { Empty, PageHeader, SectionTitle } from "@/components/ui";
import { weekday, ymd } from "@/lib/kassa";

// Bosh sahifa ko'rinishi: ma'lumotni sahifa (page.tsx) yig'adi, bu yerda faqat chiziladi
export interface HomeData {
  overview: { debtors: number; totalDebt: number; totalCredit: number };
  ov: { overdueCnt: number; overdueSum: number } | null;
  rs: { debtSum: number; debtCnt: number; paySum: number; payCnt: number };
  recent: RecentItem[];
  range: { key: RangeKey; label: string };
  sp: { r?: string; from?: string; to?: string };
  keep: string;
  title: string;
}

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
function todayLabel() {
  const d = ymd();
  const [, m, dd] = d.split("-").map(Number);
  return `${weekday(d)}, ${dd}-${MONTHS[m - 1]}`;
}

export function HomeView({ overview, ov, rs, recent, range, sp, keep }: HomeData) {
  const period = range.key === "today" ? "bugun" : range.label.toLowerCase();
  return (
    <div>
      <PageHeader title="Bosh sahifa" sub={todayLabel()} />

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-8">
        <div>
          {/* Umumiy qarz */}
          <section className="mb-4 overflow-hidden rounded-[var(--radius-sheet)] bg-brand text-white shadow-lg shadow-brand/20">
            <div className="px-5 pb-4 pt-5">
              <div className="flex items-center justify-between gap-2 text-sm font-medium text-brand-100">
                <span>Umumiy nasiya</span>
                <span className="tabular rounded-full bg-white/15 px-2.5 py-0.5 text-[13px] font-semibold text-white">{overview.debtors} qarzdor</span>
              </div>
              <div className="tabular mt-1 text-[40px] font-extrabold leading-tight tracking-tight">
                {fmt(overview.totalDebt)} <span className="text-lg font-semibold text-brand-100">so'm</span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                {ov && ov.overdueCnt > 0 ? (
                  <Link href="/customers?f=overdue" className="press rounded-[var(--radius-control)] bg-white/10 px-3 py-2.5 hover:bg-white/15">
                    <div className="flex items-center gap-1.5 text-[13px] text-brand-100">
                      <Clock size={14} /> {OVERDUE_DAYS}+ kunlik qarz
                    </div>
                    <div className="tabular mt-0.5 font-bold">
                      {fmt(ov.overdueSum)} <span className="text-[13px] font-medium text-brand-100">· {ov.overdueCnt} ta</span>
                    </div>
                  </Link>
                ) : (
                  <div className="rounded-[var(--radius-control)] bg-white/10 px-3 py-2.5">
                    <div className="text-[13px] text-brand-100">{OVERDUE_DAYS}+ kunlik qarz</div>
                    <div className="mt-0.5 font-bold">yo'q</div>
                  </div>
                )}
                <div className="rounded-[var(--radius-control)] bg-white/10 px-3 py-2.5">
                  <div className="text-[13px] text-brand-100">Haqdorlar</div>
                  <div className="tabular mt-0.5 font-bold">+{fmt(overview.totalCredit)}</div>
                </div>
              </div>
            </div>
            <ZebraStripes className="h-2.5" />
          </section>

          <HomeActions />

          <RangeFilter rangeKey={range.key} label={range.label} from={sp.from} to={sp.to} />

          <div className="mb-6 grid grid-cols-2 gap-3">
            <StatLink
              href={`/amallar?t=debt${keep}`}
              icon={<ShoppingBag size={16} />}
              tone="bg-debt-50 text-debt-700"
              label="Nasiya"
              value={rs.debtSum}
              count={rs.debtCnt}
              period={period}
            />
            <StatLink
              href={`/amallar?t=pay${keep}`}
              icon={<HandCoins size={16} />}
              tone="bg-brand-50 text-brand-700"
              label="To'lov"
              value={rs.paySum}
              count={rs.payCnt}
              period={period}
            />
          </div>
        </div>

        <section>
          <SectionTitle aside={recent.length >= 30 ? "oxirgi 30 tasi" : period}>So'nggi amallar</SectionTitle>
          <RecentList recent={recent} />
        </section>
      </div>
    </div>
  );
}

function StatLink({ href, icon, tone, label, value, count, period }: { href: string; icon: React.ReactNode; tone: string; label: string; value: number; count: number; period: string }) {
  return (
    <Link href={href} className="card card-link block px-4 py-3.5">
      <div className="flex items-center gap-2">
        <span className={`grid size-8 shrink-0 place-items-center rounded-full ${tone}`}>{icon}</span>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink-soft">{label}</span>
        <ChevronRight size={16} className="shrink-0 text-slate-300" />
      </div>
      <div className="tabular mt-2 text-[22px] font-extrabold leading-tight text-ink">{fmt(value)}</div>
      <div className="truncate text-[13px] text-ink-faint">{count} ta · {period}</div>
    </Link>
  );
}

export interface RecentItem {
  id: string;
  kind: "debt" | "pay" | "out";
  date: string;
  amount: number;
  title: string;
  meta: string;
  href: string;
}

const KIND = {
  debt: { icon: ShoppingBag, circle: "bg-debt-50 text-debt-700", amount: "text-debt-600", sign: "−" },
  pay: { icon: HandCoins, circle: "bg-brand-50 text-brand-700", amount: "text-brand-600", sign: "+" },
  out: { icon: ArrowUpRight, circle: "bg-accent-50 text-accent-700", amount: "text-accent-700", sign: "−" },
};

const when = (iso: string) => (fmtDate(iso) === fmtDate(new Date().toISOString()) ? fmtTime(iso) : `${fmtDate(iso).slice(0, 5)} ${fmtTime(iso)}`);

function RecentList({ recent }: { recent: RecentItem[] }) {
  if (recent.length === 0) return <Empty>Bu davrda amal yo'q</Empty>;
  return (
    <div className="card divide-y divide-line overflow-hidden">
      {recent.map((t) => {
        const k = KIND[t.kind];
        const Icon = k.icon;
        return (
          <Link key={t.id} href={t.href} className="flex min-h-16 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-slate-50 active:bg-slate-100">
            <span className={`grid size-10 shrink-0 place-items-center rounded-full ${k.circle}`}>
              <Icon size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-semibold text-ink">{t.title}</div>
              <div className="truncate text-[13px] text-ink-faint">
                <span className="tabular">{when(t.date)}</span>
                {t.meta ? ` · ${t.meta}` : ""}
              </div>
            </div>
            <div className={`tabular shrink-0 text-[15px] font-bold ${k.amount}`}>
              {k.sign}
              {fmt(t.amount)}
            </div>
          </Link>
        );
      })}
    </div>
  );
}
