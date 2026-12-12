import { requireUser } from "@/lib/auth";
import { resolveRange } from "@/lib/format";
import { getAdminOverview, getDebtOverview, getRecentExpenses, getLedgerStats, getRecentCustomerTxns } from "@/lib/queries";
import { METHOD_LABEL, categoryLabel, ymd, type Method } from "@/lib/kassa";
import { HomeView, type RecentItem } from "@/components/home-view";

type SP = { r?: string; from?: string; to?: string };

export default async function HomePage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireUser(); // admin ham, xodim ham bir xil ko'radi
  const sp = await searchParams;
  const range = resolveRange(sp.r, sp.from, sp.to);
  const [overview, rs, txns, cash, ov] = await Promise.all([
    getDebtOverview(),
    getLedgerStats(range.from, range.to),
    getRecentCustomerTxns(range.from, range.to, 30),
    getRecentExpenses(range.from, range.to, 30),
    getAdminOverview().catch(() => null),
  ]);
  // So'nggi amallar: nasiya, to'lov va chiqimlar birga, vaqt bo'yicha
  const recent: RecentItem[] = [
    ...txns.map((t) => ({
      id: t.id,
      kind: t.type,
      date: t.date,
      amount: t.amount,
      title: t.customerName,
      meta: [t.note, t.seller_name].filter(Boolean).join(" · "),
      href: `/customers/${t.customer_id}`,
    })),
    ...cash.map((e) => ({
      id: e.id,
      kind: "out" as const,
      date: e.date,
      amount: e.amount,
      title: `Chiqim: ${categoryLabel(e.category)}`,
      meta: [METHOD_LABEL[(e.method as Method) ?? "naqd"] ?? "Naqd", e.note].filter(Boolean).join(" · "),
      href: `/kassa?r=custom&from=${ymd(new Date(e.date))}`,
    })),
  ]
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, 30);
  // Kartalardan ochiladigan ro'yxat ham shu davr bilan ochiladi
  const keep = range.key === "today" ? "" : `&r=${range.key}${range.key === "custom" ? `&from=${sp.from ?? ""}${sp.to ? `&to=${sp.to}` : ""}` : ""}`;
  const title = range.key === "today" ? "Bugungi" : range.label + ":";

  return <HomeView overview={overview} ov={ov} rs={rs} recent={recent} range={{ key: range.key, label: range.label }} sp={sp} keep={keep} title={title} />;
}
