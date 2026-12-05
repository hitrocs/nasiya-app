import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/supabase";
import { env } from "@/lib/env";
import { fmtDate, resolveRange } from "@/lib/format";
import { OVERDUE_DAYS } from "@/lib/debt";
import { STATUS, type StatusKey } from "@/lib/status";

const RISKY = ["kechiktiradi", "xavfli", "nasiya_yoq"];
import { computeDay, emptyDay, groupFlows, ymd } from "@/lib/kassa";
import {
  getClosing,
  getDailyFlows,
  countPhonesAddedSince,
  getAdminOverview,
  getCashStats,
  getDebtOverview,
  getLedgerStats,
  getRecentCustomerTxns,
  getStaffDayStats,
} from "@/lib/queries";
import { formatDailyReport, type DailyReportData } from "@/lib/report-format";
import { tgSend } from "@/lib/telegram";

export async function collectDailyReport(now = new Date()): Promise<DailyReportData> {
  const day = resolveRange("today", undefined, undefined, now);
  const today = ymd(now);
  const [ledger, cash, debt, ov, staff, txns, addedToday, flowRows, closing] = await Promise.all([
    getLedgerStats(day.from, day.to),
    getCashStats(day.from, day.to),
    getDebtOverview(),
    getAdminOverview(OVERDUE_DAYS),
    getStaffDayStats(day.from, day.to),
    getRecentCustomerTxns(day.from, day.to, 1000),
    countPhonesAddedSince(day.from),
    getDailyFlows(today, today),
    getClosing(today),
  ]);
  const flows = groupFlows(flowRows).get(today) ?? emptyDay(today);
  const k = computeDay(flows, closing);

  const byCustomer = new Map<string, { name: string; sum: number }>();
  for (const t of txns) {
    if (t.type !== "debt") continue;
    const cur = byCustomer.get(t.customer_id) ?? { name: t.customerName, sum: 0 };
    cur.sum += t.amount;
    byCustomer.set(t.customer_id, cur);
  }

  return {
    shop: env.shopName(),
    dateLabel: fmtDate(now),
    debt: { cnt: ledger.debtCnt, sum: ledger.debtSum },
    pay: { cnt: ledger.payCnt, sum: ledger.paySum },
    cash: { inCnt: cash.inCnt, inSum: cash.inSum, outCnt: cash.outCnt, outSum: cash.outSum },
    totalDebt: debt.totalDebt,
    debtors: debt.debtors,
    overdue: { days: OVERDUE_DAYS, cnt: ov.overdueCnt, sum: ov.overdueSum },
    phones: { withPhone: ov.withPhone, customers: ov.customers, addedToday, tgLinked: ov.tgLinked },
    staff,
    topDebt: [...byCustomer.values()].sort((a, b) => b.sum - a.sum).slice(0, 3),
    overLimit: txns.filter((t) => t.type === "debt" && t.over_limit).map((t) => ({ name: t.customerName, amount: t.amount })),
    sales: k.closed && k.sales ? { total: k.total ?? 0, ...k.sales, closedBy: closing?.updated_by ?? closing?.closed_by ?? null } : null,
    expense: k.expense,
    otherIn: k.otherIn,
    risky: txns
      .filter((t) => t.type === "debt" && t.cust_status && RISKY.includes(t.cust_status))
      .map((t) => ({ name: t.customerName, amount: t.amount, status: STATUS[t.cust_status as StatusKey].label })),
  };
}

// Hisobotni guruhga (REPORT_CHAT_ID) va Telegramini ulagan faol adminlarga yuboradi
export async function sendDailyReport(now = new Date()): Promise<{ sent: number; failed: number; recipients: number; errors: string[] }> {
  const { data: admins, error } = await db()
    .from("app_users")
    .select("id,tg_chat_id")
    .eq("role", "admin")
    .eq("active", true)
    .not("tg_chat_id", "is", null);
  if (error) throw new Error(error.message);
  const chats = new Set<number>((admins ?? []).map((a) => Number(a.tg_chat_id)));
  const group = env.reportChatId();
  if (group) chats.add(group);
  if (!chats.size) return { sent: 0, failed: 0, recipients: 0, errors: [] };

  const text = formatDailyReport(await collectDailyReport(now));
  const base = env.appUrl();
  const extra = base ? { reply_markup: { inline_keyboard: [[{ text: "Saytni ochish", url: base }]] } } : {};
  let sent = 0;
  let failed = 0;
  const errors: string[] = [];
  for (const chat of chats) {
    const r = await tgSend(chat, text, extra);
    if (r.ok) sent++;
    else {
      failed++;
      if (r.error) errors.push(r.error);
    }
  }
  return { sent, failed, recipients: chats.size, errors };
}

// ---------- Admin Telegramini ulash: imzolangan /start kodi ----------
// Format: adm_<uid hex32>_<imzo16>  (Telegram start parametri: 64 belgigacha, [A-Za-z0-9_-])
function sign(uidHex: string): string {
  return createHmac("sha256", env.sessionSecret() ?? "").update(`adm:${uidHex}`).digest("hex").slice(0, 16);
}

export function adminLinkCode(userId: string): string {
  const hex = userId.replace(/-/g, "");
  return `adm_${hex}_${sign(hex)}`;
}

export function parseAdminLinkCode(code: string): string | null {
  const m = /^adm_([0-9a-f]{32})_([0-9a-f]{16})$/.exec(code);
  if (!m || !env.sessionSecret()) return null;
  const a = Buffer.from(sign(m[1]));
  const b = Buffer.from(m[2]);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const h = m[1];
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
