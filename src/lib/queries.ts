import "server-only";
import { db, dbError } from "@/lib/supabase";
import { phoneDigits } from "@/lib/format";
import type {
  CashEntry,
  CustomerLite,
  CustomerRow,
  CustomerTxn,
  PartnerRow,
  PartnerTxn,
} from "@/lib/types";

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

export async function getRecentCustomerTxns(from: Date, to: Date, limit = 30) {
  const { data, error } = await db()
    .from("customer_txns")
    .select("id,customer_id,type,amount,note,date,deleted")
    .eq("deleted", false)
    .gte("date", from.toISOString())
    .lt("date", to.toISOString())
    .order("date", { ascending: false })
    .limit(limit);
  if (error) throw dbError(error);
  const txns = (data ?? []).map(mapTxn) as CustomerTxn[];
  const ids = [...new Set(txns.map((t) => t.customer_id))];
  const names = new Map<string, string>();
  if (ids.length) {
    const res = await db().from("customers").select("id,name").in("id", ids);
    if (res.error) throw dbError(res.error);
    for (const c of res.data ?? []) names.set(String(c.id), String(c.name));
  }
  return txns.map((t) => ({ ...t, customerName: names.get(t.customer_id) ?? "—" }));
}

// ---------- Mijozlar ----------
export async function listCustomers(): Promise<CustomerRow[]> {
  const { data, error } = await db()
    .from("customer_summary")
    .select("id,name,phone,note,balance,txn_count,last_txn,tg_chat_id")
    .order("name", { ascending: true })
    .limit(5000);
  if (error) throw dbError(error);
  return (data ?? []).map(mapCustomer);
}

export async function getCustomer(id: string): Promise<CustomerRow | null> {
  const { data, error } = await db()
    .from("customer_summary")
    .select("id,name,phone,note,balance,txn_count,last_txn,tg_chat_id")
    .eq("id", id)
    .maybeSingle();
  if (error) throw dbError(error);
  return data ? mapCustomer(data) : null;
}

export async function getCustomerTxns(customerId: string): Promise<CustomerTxn[]> {
  const { data, error } = await db()
    .from("customer_txns")
    .select("id,customer_id,type,amount,note,date,deleted")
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
  let query = db().from("customer_summary").select("id,name,phone,balance,tg_chat_id");
  if (digits.length >= 4 && !/[a-zA-Z]/.test(term)) {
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
  }));
}

export async function getCustomerLite(id: string): Promise<CustomerLite | null> {
  const c = await getCustomer(id);
  return c ? { id: c.id, name: c.name, phone: c.phone, balance: c.balance, tg: c.tg_chat_id != null } : null;
}

export async function customersByPhone(digits: string): Promise<CustomerRow[]> {
  const { data, error } = await db().rpc("customers_by_phone", { p_digits: digits });
  if (error) throw dbError(error);
  const ids = (data ?? []).map((r: { id: string }) => r.id);
  if (!ids.length) return [];
  const res = await db()
    .from("customer_summary")
    .select("id,name,phone,note,balance,txn_count,last_txn,tg_chat_id")
    .in("id", ids);
  if (res.error) throw dbError(res.error);
  return (res.data ?? []).map(mapCustomer);
}

export async function customersByChat(chatId: number): Promise<CustomerRow[]> {
  const { data, error } = await db()
    .from("customer_summary")
    .select("id,name,phone,note,balance,txn_count,last_txn,tg_chat_id")
    .eq("tg_chat_id", chatId);
  if (error) throw dbError(error);
  return (data ?? []).map(mapCustomer);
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
    .select("id,type,amount,note,date,deleted")
    .gte("date", from.toISOString())
    .lt("date", to.toISOString())
    .order("date", { ascending: false })
    .limit(limit);
  if (error) throw dbError(error);
  return (data ?? []).map(mapTxn) as CashEntry[];
}

// ---------- Hamkorlar ----------
export async function listPartners(): Promise<PartnerRow[]> {
  const { data, error } = await db()
    .from("partner_summary")
    .select("id,name,phone,balance,txn_count")
    .order("name", { ascending: true });
  if (error) throw dbError(error);
  return (data ?? []).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    phone: (r.phone as string | null) ?? null,
    balance: num(r.balance),
    txn_count: num(r.txn_count),
  }));
}

export async function getPartner(id: string): Promise<PartnerRow | null> {
  const { data, error } = await db()
    .from("partner_summary")
    .select("id,name,phone,balance,txn_count")
    .eq("id", id)
    .maybeSingle();
  if (error) throw dbError(error);
  return data
    ? { id: String(data.id), name: String(data.name), phone: data.phone ?? null, balance: num(data.balance), txn_count: num(data.txn_count) }
    : null;
}

export async function getPartnerTxns(partnerId: string): Promise<PartnerTxn[]> {
  const { data, error } = await db()
    .from("partner_txns")
    .select("id,partner_id,type,amount,note,date,deleted")
    .eq("partner_id", partnerId)
    .order("date", { ascending: false })
    .limit(500);
  if (error) throw dbError(error);
  return (data ?? []).map(mapTxn) as PartnerTxn[];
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
