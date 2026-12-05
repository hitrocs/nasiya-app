import "server-only";
import { db, dbError } from "@/lib/supabase";
import { phoneDigits } from "@/lib/format";
import { OVERDUE_DAYS } from "@/lib/debt";
import { customerStatus } from "@/lib/status";
import type {
  CashEntry,
  CustomerLite,
  CustomerRow,
  CustomerTxn,
  Seller,
} from "@/lib/types";
import type { Closing, FlowRow } from "@/lib/kassa";

const num = (v: unknown) => Number(v) || 0;

function mapCustomer(r: Record<string, unknown>): CustomerRow {
  return {
    id: String(r.id),
    name: String(r.name ?? ""),
    phone: (r.phone as string | null) ?? null,
    note: (r.note as string | null) ?? null,
    balance: num(r.balance),
    txn_count: num(r.txn_count),
    last_txn: (r.last_txn as string | null) ?? null,
    tg_chat_id: r.tg_chat_id == null ? null : num(r.tg_chat_id),
    tg_notify: r.tg_notify !== false,
    last_pay: (r.last_pay as string | null) ?? null,
    first_txn: (r.first_txn as string | null) ?? null,
    credit_limit: r.credit_limit == null ? null : num(r.credit_limit),
    pay_count: num(r.pay_count),
    status_override: (r.status_override as string | null) ?? null,
    status_note: (r.status_note as string | null) ?? null,
    code: r.code == null ? null : num(r.code),
  };
}

const mapTxn = <T extends { amount: unknown; deleted: unknown }>(r: T) => ({
  ...r,
  amount: num(r.amount),
  deleted: !!r.deleted,
});

// ---------- Bosh sahifa ----------
export async function getDebtOverview() {
  const { data, error } = await db().rpc("debt_overview");
  if (error) throw dbError(error);
  const r = (Array.isArray(data) ? data[0] : data) ?? {};
  return {
    totalDebt: num(r.total_debt),
    debtors: num(r.debtors),
    totalCredit: num(r.total_credit),
    customers: num(r.customers),
  };
}

export async function getLedgerStats(from: Date, to: Date) {
  const { data, error } = await db().rpc("ledger_stats", { p_from: from.toISOString(), p_to: to.toISOString() });
  if (error) throw dbError(error);
  const r = (Array.isArray(data) ? data[0] : data) ?? {};
  return { debtSum: num(r.debt_sum), debtCnt: num(r.debt_cnt), paySum: num(r.pay_sum), payCnt: num(r.pay_cnt) };
}

export async function getRecentCustomerTxns(from: Date, to: Date, limit = 30, type?: "debt" | "pay") {
  let q = db()
    .from("customer_txns")
    .select("id,customer_id,type,amount,note,date,deleted,created_by,created_at,over_limit,seller_name,cust_status")
    .not("deleted", "is", true)
    .gte("date", from.toISOString())
    .lt("date", to.toISOString());
  if (type) q = q.eq("type", type);
  const { data, error } = await q.order("date", { ascending: false }).limit(limit);
  if (error) throw dbError(error);
  const txns = (data ?? []).map(mapTxn) as CustomerTxn[];
  const ids = [...new Set(txns.map((t) => t.customer_id))];
  const names = new Map<string, string>();
  if (ids.length) {
    const res = await db().from("customers").select("id,name").in("id", ids).is("deleted_at", null);
    if (res.error) throw dbError(res.error);
    for (const c of res.data ?? []) names.set(String(c.id), String(c.name));
  }
  // O'chirilgan mijozlarning amallari ko'rsatilmaydi
  return txns.filter((t) => names.has(t.customer_id)).map((t) => ({ ...t, customerName: names.get(t.customer_id)! }));
}

// ---------- Mijozlar ----------
export async function listCustomers(): Promise<CustomerRow[]> {
  const { data, error } = await db()
    .from("customer_summary")
    .select("id,name,phone,note,balance,txn_count,last_txn,tg_chat_id,tg_notify,last_pay,first_txn,credit_limit,pay_count,status_override,status_note,code")
    .order("name", { ascending: true })
    .limit(5000);
  if (error) throw dbError(error);
  return (data ?? []).map(mapCustomer);
}

export async function getCustomer(id: string): Promise<CustomerRow | null> {
  const { data, error } = await db()
    .from("customer_summary")
    .select("id,name,phone,note,balance,txn_count,last_txn,tg_chat_id,tg_notify,last_pay,first_txn,credit_limit,pay_count,status_override,status_note,code")
    .eq("id", id)
    .maybeSingle();
  if (error) throw dbError(error);
  return data ? mapCustomer(data) : null;
}

export async function getCustomerTxns(customerId: string): Promise<CustomerTxn[]> {
  const { data, error } = await db()
    .from("customer_txns")
    .select("id,customer_id,type,amount,note,date,deleted,created_by,created_at,seller_name")
    .eq("customer_id", customerId)
    .order("date", { ascending: false })
    .limit(500);
  if (error) throw dbError(error);
  return (data ?? []).map(mapTxn) as CustomerTxn[];
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (m) => "\\" + m);
}

// Jonli qidiruv (picker va dublikat tekshiruvi uchun)
export async function searchCustomers(q: string, limit = 8): Promise<CustomerLite[]> {
  const term = q.trim().slice(0, 60);
  if (!term) return [];
  const digits = phoneDigits(term);
  let query = db().from("customer_summary").select("id,name,phone,balance,tg_chat_id,last_pay,first_txn,pay_count,status_override");
  if (/^\d{6}$/.test(term)) {
    // 6 xonali raqam: mijoz ID yoki telefon qismi
    query = query.or(`code.eq.${term},phone_digits.ilike.%${digits}%`);
  } else if (digits.length >= 4 && !/[a-zA-Z]/.test(term)) {
    query = query.or(`name.ilike.%${escapeLike(term)}%,phone_digits.ilike.%${digits}%`);
  } else {
    query = query.ilike("name", `%${escapeLike(term)}%`);
  }
  const { data, error } = await query.order("name", { ascending: true }).limit(limit);
  if (error) throw dbError(error);
  return (data ?? []).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    phone: (r.phone as string | null) ?? null,
    balance: num(r.balance),
    tg: r.tg_chat_id != null,
    status: customerStatus({
      balance: num(r.balance),
      last_pay: (r.last_pay as string | null) ?? null,
      first_txn: (r.first_txn as string | null) ?? null,
      pay_count: num(r.pay_count),
      status_override: (r.status_override as string | null) ?? null,
    }),
  }));
}

export async function getCustomerLite(id: string): Promise<CustomerLite | null> {
  const c = await getCustomer(id);
  return c ? { id: c.id, name: c.name, phone: c.phone, balance: c.balance, tg: c.tg_chat_id != null, status: customerStatus(c) } : null;
}

export async function customersByPhone(digits: string): Promise<CustomerRow[]> {
  const { data, error } = await db().rpc("customers_by_phone", { p_digits: digits });
  if (error) throw dbError(error);
  const ids = (data ?? []).map((r: { id: string }) => r.id);
  if (!ids.length) return [];
  const res = await db()
    .from("customer_summary")
    .select("id,name,phone,note,balance,txn_count,last_txn,tg_chat_id,tg_notify,last_pay,first_txn,credit_limit,pay_count,status_override,status_note,code")
    .in("id", ids);
  if (res.error) throw dbError(res.error);
  return (res.data ?? []).map(mapCustomer);
}

export async function customersByChat(chatId: number): Promise<CustomerRow[]> {
  const { data, error } = await db()
    .from("customer_summary")
    .select("id,name,phone,note,balance,txn_count,last_txn,tg_chat_id,tg_notify,last_pay,first_txn,credit_limit,pay_count,status_override,status_note,code")
    .eq("tg_chat_id", chatId);
  if (error) throw dbError(error);
  return (data ?? []).map(mapCustomer);
}

// Mijoz kabineti: bir nechta hisob bo'yicha so'nggi amallar
export async function getTxnsForCustomers(ids: string[], limit = 200): Promise<CustomerTxn[]> {
  if (!ids.length) return [];
  const { data, error } = await db()
    .from("customer_txns")
    .select("id,customer_id,type,amount,note,date,deleted")
    .in("customer_id", ids)
    .not("deleted", "is", true)
    .order("date", { ascending: false })
    .limit(limit);
  if (error) throw dbError(error);
  return (data ?? []).map(mapTxn) as CustomerTxn[];
}

// ---------- Kassa ----------
export async function getCashStats(from: Date, to: Date) {
  const { data, error } = await db().rpc("cash_stats", { p_from: from.toISOString(), p_to: to.toISOString() });
  if (error) throw dbError(error);
  const r = (Array.isArray(data) ? data[0] : data) ?? {};
  return { inSum: num(r.in_sum), inCnt: num(r.in_cnt), outSum: num(r.out_sum), outCnt: num(r.out_cnt) };
}

export async function getCashEntries(from: Date, to: Date, limit = 60): Promise<CashEntry[]> {
  const { data, error } = await db()
    .from("cash_entries")
    .select("id,type,amount,note,date,deleted,created_by,created_at,method,category")
    .gte("date", from.toISOString())
    .lt("date", to.toISOString())
    .order("date", { ascending: false })
    .limit(limit);
  if (error) throw dbError(error);
  return (data ?? []).map(mapTxn) as CashEntry[];
}

// So'nggi chiqimlar (bosh sahifadagi "So'nggi amallar" uchun)
export async function getRecentExpenses(from: Date, to: Date, limit = 30): Promise<CashEntry[]> {
  const { data, error } = await db()
    .from("cash_entries")
    .select("id,type,amount,note,date,deleted,created_by,created_at,method,category")
    .eq("type", "out")
    .not("deleted", "is", true)
    .gte("date", from.toISOString())
    .lt("date", to.toISOString())
    .order("date", { ascending: false })
    .limit(limit);
  if (error) throw dbError(error);
  return (data ?? []).map(mapTxn) as CashEntry[];
}

// ---------- Xabarnomalar ----------
export async function getRecentNotifications(limit = 20) {
  const { data, error } = await db()
    .from("notifications")
    .select("id,created_at,customer_id,channel,to_address,body,status,error")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw dbError(error);
  return data ?? [];
}

export async function countSmsSentToday(since: Date): Promise<number> {
  const { count, error } = await db()
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("channel", "sms")
    .eq("status", "sent")
    .gte("created_at", since.toISOString());
  if (error) throw dbError(error);
  return count ?? 0;
}

// ---------- Foydalanuvchilar ----------
export interface AppUserRow {
  id: string;
  login: string;
  name: string;
  role: "admin" | "staff";
  active: boolean;
  created_at: string;
}

export async function listUsers(): Promise<AppUserRow[]> {
  const { data, error } = await db()
    .from("app_users")
    .select("id,login,name,role,active,created_at")
    .order("role", { ascending: true })
    .order("login", { ascending: true });
  if (error) throw dbError(error);
  return (data ?? []) as AppUserRow[];
}

// ---------- Qarz nazorati va hisobot ----------

export async function getAdminOverview(overdueDays = OVERDUE_DAYS) {
  const { data, error } = await db().rpc("admin_overview", { p_overdue_days: overdueDays });
  if (error) throw dbError(error);
  const r = (Array.isArray(data) ? data[0] : data) ?? {};
  return {
    customers: num(r.customers),
    withPhone: num(r.with_phone),
    tgLinked: num(r.tg_linked),
    debtors: num(r.debtors),
    debtorsNoPhone: num(r.debtors_no_phone),
    overdueCnt: num(r.overdue_cnt),
    overdueSum: num(r.overdue_sum),
  };
}

export async function getStaffDayStats(from: Date, to: Date) {
  const { data, error } = await db().rpc("staff_day_stats", { p_from: from.toISOString(), p_to: to.toISOString() });
  if (error) throw dbError(error);
  return (data ?? []).map((r: Record<string, unknown>) => ({
    login: String(r.login),
    debtCnt: num(r.debt_cnt),
    debtSum: num(r.debt_sum),
    payCnt: num(r.pay_cnt),
    paySum: num(r.pay_sum),
    overLimitCnt: num(r.over_limit_cnt),
  }));
}

// Umumiy sozlamalar (kalit-qiymat)
export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const { data, error } = await db().from("app_settings").select("value").eq("key", key).maybeSingle();
  if (error) throw dbError(error);
  return data ? (data.value as T) : fallback;
}

export async function getDefaultCreditLimit(): Promise<number | null> {
  const v = await getSetting<number | null>("default_credit_limit", null);
  return typeof v === "number" && v > 0 ? v : null;
}

export async function countPhonesAddedSince(since: Date): Promise<number> {
  const { count, error } = await db()
    .from("customers")
    .select("id", { count: "exact", head: true })
    .gte("phone_updated_at", since.toISOString());
  if (error) throw dbError(error);
  return count ?? 0;
}

// ---------- Sotuvchilar ----------
export async function listSellers(activeOnly = true): Promise<Seller[]> {
  let q = db().from("sellers").select("id,name,active").order("sort", { ascending: true }).order("name", { ascending: true });
  if (activeOnly) q = q.eq("active", true);
  const { data, error } = await q;
  if (error) throw dbError(error);
  return (data ?? []) as Seller[];
}

export async function getCustomerByCode(code: number): Promise<CustomerRow | null> {
  const { data, error } = await db()
    .from("customer_summary")
    .select("id,name,phone,note,balance,txn_count,last_txn,tg_chat_id,tg_notify,last_pay,first_txn,credit_limit,pay_count,status_override,status_note,code")
    .eq("code", code)
    .maybeSingle();
  if (error) throw dbError(error);
  return data ? mapCustomer(data) : null;
}

// ---------- Kassa: kunlik oqimlar va kun yopish ----------
export async function getDailyFlows(fromDay: string, toDay: string): Promise<FlowRow[]> {
  const { data, error } = await db().rpc("daily_flows", { p_from: fromDay, p_to: toDay });
  if (error) throw dbError(error);
  return (data ?? []).map((r: Record<string, unknown>) => ({
    day: String(r.day),
    kind: r.kind as FlowRow["kind"],
    method: (r.method as string | null) ?? null,
    category: (r.category as string | null) ?? null,
    total: num(r.total),
    cnt: num(r.cnt),
  }));
}

const CLOSING_COLS = "day,opening_cash,closing_cash,humo,uzcard,click,note,closed_by,updated_by";
const mapClosing = (r: Record<string, unknown>): Closing => ({
  day: String(r.day),
  opening_cash: num(r.opening_cash),
  closing_cash: num(r.closing_cash),
  humo: num(r.humo),
  uzcard: num(r.uzcard),
  click: num(r.click),
  note: (r.note as string | null) ?? null,
  closed_by: (r.closed_by as string | null) ?? null,
  updated_by: (r.updated_by as string | null) ?? null,
});

export async function getClosings(fromDay: string, toDay: string): Promise<Closing[]> {
  const { data, error } = await db().from("daily_closings").select(CLOSING_COLS).gte("day", fromDay).lte("day", toDay).order("day");
  if (error) throw dbError(error);
  return (data ?? []).map(mapClosing);
}

export async function getClosing(day: string): Promise<Closing | null> {
  const { data, error } = await db().from("daily_closings").select(CLOSING_COLS).eq("day", day).maybeSingle();
  if (error) throw dbError(error);
  return data ? mapClosing(data) : null;
}

// Ertalabki naqd uchun: oldingi yopilgan kunning kechki naqdi
