// Kassa hisob-kitobi: sof funksiyalar (brauzerda ham, serverda ham, testda ham).
//
// Asosiy qoida:
//   SAVDO (aylanma) = naqd savdo + Humo + Uzcard + Click + shu kuni BERILGAN nasiya.
//   Nasiya to'lovi savdo emas: tovar nasiya berilgan kuni sotilgan. To'langanda bu "qarz qaytishi" (pul tushumi).
//   Aks holda bitta savdo ikki marta hisoblanadi.
//
// Naqd savdo kassadagi pulni sanab topiladi (do'konda kassa apparati yo'q):
//   naqd savdo = kechki naqd - ertalabki naqd + naqd chiqimlar - naqd boshqa kirim - naqd qaytgan nasiya
// Karta/Click: terminal hisoboti ichida nasiya to'lovlari ham bor, ular ayiriladi:
//   Humo savdo = Humo terminal jami - Humo orqali qaytgan nasiya - Humo orqali boshqa kirim

export const METHODS = ["naqd", "humo", "uzcard", "click"] as const;
export type Method = (typeof METHODS)[number];
export const METHOD_LABEL: Record<Method, string> = { naqd: "Naqd", humo: "Humo", uzcard: "Uzcard", click: "Click" };

export const EXPENSE_CATEGORIES = [
  ["tovar", "Tovar (yetkazib beruvchi)"],
  ["xojalik", "Xo'jalik"],
  ["oylik", "Oylik"],
  ["ijara", "Ijara, kommunal"],
  ["egasi", "Egasi oldi"],
  ["boshqa", "Boshqa"],
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number][0];
export const categoryLabel = (c: string | null | undefined) =>
  EXPENSE_CATEGORIES.find(([k]) => k === c)?.[1] ?? "Belgilanmagan";

const zero = (): Record<Method, number> => ({ naqd: 0, humo: 0, uzcard: 0, click: 0 });

export interface FlowRow {
  day: string; // YYYY-MM-DD (Toshkent)
  kind: "debt" | "pay" | "in" | "out";
  method: string | null;
  category: string | null;
  total: number;
  cnt: number;
}

export interface Closing {
  day: string;
  opening_cash: number;
  closing_cash: number;
  humo: number;
  uzcard: number;
  click: number;
  note: string | null;
  closed_by: string | null;
  updated_by?: string | null;
}

export interface DayFlows {
  day: string;
  debt: number; // shu kuni berilgan nasiya
  debtCnt: number;
  pay: Record<Method, number>; // qaytgan nasiya (usul bo'yicha)
  payCnt: number;
  out: Record<Method, number>; // chiqim
  outCnt: number;
  outByCategory: Record<string, number>;
  inc: Record<Method, number>; // savdodan boshqa kirim
  incCnt: number;
}

const asMethod = (m: string | null): Method => ((METHODS as readonly string[]).includes(m ?? "") ? (m as Method) : "naqd");

export function emptyDay(day: string): DayFlows {
  return { day, debt: 0, debtCnt: 0, pay: zero(), payCnt: 0, out: zero(), outCnt: 0, outByCategory: {}, inc: zero(), incCnt: 0 };
}

export function groupFlows(rows: FlowRow[]): Map<string, DayFlows> {
  const m = new Map<string, DayFlows>();
  for (const r of rows) {
    const d = m.get(r.day) ?? emptyDay(r.day);
    const meth = asMethod(r.method);
    if (r.kind === "debt") {
      d.debt += r.total;
      d.debtCnt += r.cnt;
    } else if (r.kind === "pay") {
      d.pay[meth] += r.total;
      d.payCnt += r.cnt;
    } else if (r.kind === "out") {
      d.out[meth] += r.total;
      d.outCnt += r.cnt;
      const cat = r.category ?? "";
      d.outByCategory[cat] = (d.outByCategory[cat] ?? 0) + r.total;
    } else if (r.kind === "in") {
      d.inc[meth] += r.total;
      d.incCnt += r.cnt;
    }
    m.set(r.day, d);
  }
  return m;
}

const sum = (r: Record<Method, number>) => r.naqd + r.humo + r.uzcard + r.click;

export interface DayResult {
  day: string;
  closed: boolean;
  sales: { naqd: number; humo: number; uzcard: number; click: number; nasiya: number } | null; // yopilmagan kunda null
  total: number | null; // savdo (aylanma)
  nasiya: number; // berilgan nasiya (har doim ma'lum)
  repaid: number; // qaytgan nasiya
  otherIn: number;
  expense: number;
  cashIn: number | null; // pul tushumi: savdo (nasiyasiz) + qaytgan nasiya + boshqa kirim
  warnings: string[];
}

export function computeDay(f: DayFlows, c: Closing | null | undefined): DayResult {
  const base = {
    day: f.day,
    nasiya: f.debt,
    repaid: sum(f.pay),
    otherIn: sum(f.inc),
    expense: sum(f.out),
  };
  if (!c) return { ...base, closed: false, sales: null, total: null, cashIn: null, warnings: [] };

  const warnings: string[] = [];
  const naqd = c.closing_cash - c.opening_cash + f.out.naqd - f.inc.naqd - f.pay.naqd;
  const card = (m: "humo" | "uzcard" | "click") => c[m] - f.pay[m] - f.inc[m];
  const humo = card("humo");
  const uzcard = card("uzcard");
  const click = card("click");
  if (naqd < 0) warnings.push("Naqd savdo manfiy chiqdi: kassa sanog'i yoki chiqimlarni tekshiring");
  for (const [m, v] of [
    ["Humo", humo],
    ["Uzcard", uzcard],
    ["Click", click],
  ] as const) {
    if (v < 0) warnings.push(`${m} savdo manfiy chiqdi: ${m} orqali qaytgan nasiya terminal jamidan katta`);
  }
  const sales = { naqd, humo, uzcard, click, nasiya: f.debt };
  const total = naqd + humo + uzcard + click + f.debt;
  const cashIn = c.closing_cash - c.opening_cash + f.out.naqd + c.humo + c.uzcard + c.click;
  return { ...base, closed: true, sales, total, cashIn, warnings };
}

// ---- Sana yordamchilari (Toshkent, UTC+5, yozgi vaqt yo'q) ----
const OFFSET = 5 * 3_600_000;
export function ymd(d: Date = new Date()): string {
  return new Date(d.getTime() + OFFSET).toISOString().slice(0, 10);
}
export function addDays(day: string, n: number): string {
  const t = Date.parse(day + "T00:00:00Z") + n * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}
export function isYmd(s: string | undefined | null): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
}
export function dayLabel(day: string): string {
  const [y, m, d] = day.split("-");
  return `${d}.${m}.${y}`;
}
const WEEKDAYS = ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];
export function weekday(day: string): string {
  return WEEKDAYS[new Date(day + "T00:00:00Z").getUTCDay()];
}

// Savdo tuzilmasi ranglari (rang ko'rlik tekshiruvidan o'tgan tartib, o'zgartirmang)
export const SALES_SERIES = [
  ["naqd", "Naqd", "#0a8a3a"],
  ["uzcard", "Uzcard", "#257de0"],
  ["humo", "Humo", "#f2a600"],
  ["click", "Click", "#6a4ce2"],
  ["nasiya", "Nasiya", "#e0453f"],
] as const;
export type SalesKey = (typeof SALES_SERIES)[number][0];
