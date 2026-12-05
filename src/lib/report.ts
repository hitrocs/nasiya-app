import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/supabase";
import { env } from "@/lib/env";
import { fmtDate } from "@/lib/format";
import { escHtml } from "@/lib/messages";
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

export async function collectDailyReport(today: string = ymd()): Promise<DailyReportData> {
  const dayFrom = new Date(`${today}T00:00:00+05:00`);
  const day = { from: dayFrom, to: new Date(dayFrom.getTime() + 86_400_000) };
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
    dateLabel: fmtDate(dayFrom),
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

// Hisobot oluvchilar: guruh (REPORT_CHAT_ID) va Telegramini ulagan faol adminlar
async function recipients(groupOnly = false): Promise<Set<number>> {
  const chats = new Set<number>();
  const group = env.reportChatId();
  if (group) chats.add(group);
  if (groupOnly && chats.size) return chats;
  const { data: admins, error } = await db()
    .from("app_users")
    .select("id,tg_chat_id")
    .eq("role", "admin")
    .eq("active", true)
    .not("tg_chat_id", "is", null);
  if (error) throw new Error(error.message);
  for (const a of admins ?? []) chats.add(Number(a.tg_chat_id));
  return chats;
}

async function broadcast(text: string, chats: Set<number>, button?: { text: string; path: string }) {
  const base = env.appUrl();
  const extra = base && button ? { reply_markup: { inline_keyboard: [[{ text: button.text, url: base + button.path }]] } } : {};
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

// Kunlik hisobot (day: YYYY-MM-DD, Toshkent). Kun yopilmagan bo'lsa savdo "yopilmagan" bo'lib chiqadi.
export async function sendDailyReport(day: string = ymd()): Promise<{ sent: number; failed: number; recipients: number; errors: string[] }> {
  const chats = await recipients();
  if (!chats.size) return { sent: 0, failed: 0, recipients: 0, errors: [] };
  return broadcast(formatDailyReport(await collectDailyReport(day)), chats, { text: "Saytni ochish", path: "/" });
}

// Bir xil xabar bir kunda ikki marta ketmasligi uchun (cron qayta chaqirsa ham). true: birinchi marta.
export async function claimReportEvent(day: string, kind: string): Promise<boolean> {
  const { data, error } = await db().from("report_events").upsert({ day, kind }, { onConflict: "day,kind", ignoreDuplicates: true }).select("day");
  if (error) throw new Error(error.message);
  return !!data?.length;
}

// Kun yopilganda: hisobot (shu kun uchun birinchi marta yopilganda)
export async function sendClosedReport(day: string) {
  if (!(await claimReportEvent(day, "report_closed"))) return null;
  return sendDailyReport(day);
}

// Kechki eslatma guruhga (22:00 va 23:00)
export async function sendCloseReminder(day: string, second: boolean) {
  const text = second
    ? `⚠️ <b>${escHtml(env.shopName())}: kun hali yopilmagan</b>\n🗓 ${fmtDate(new Date(`${day}T12:00:00+05:00`))}\n\nKassa → «Kunni yopish». Soat 23:30 gacha yopilmasa, hisobot savdosiz yuboriladi.`
    : `⏰ <b>${escHtml(env.shopName())}: kunni yopish vaqti</b>\n🗓 ${fmtDate(new Date(`${day}T12:00:00+05:00`))}\n\nKassa → «Kunni yopish»: kassadagi naqd pulni sanang, Humo va Uzcard terminal jamini kiriting.`;
  return broadcast(text, await recipients(true), { text: "Kunni yopish", path: "/kassa" });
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
