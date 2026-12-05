// Kassa hisob-kitobi: sof funksiyalar (brauzerda ham, serverda ham, testda ham).
//
// Asosiy qoida (do'kon egasi tanlovi):
//   SAVDO = kassaga tushgan pul = Naqd + Uzcard + Humo + Click.
//   Nasiya to'lovlari shu pul ichida (naqd kassaga, karta terminalga tushadi), alohida ayirilmaydi.
//   Nasiyaga berilgan tovar savdoga qo'shilmaydi, "Nasiyaga berildi" bo'lib alohida ko'rinadi.
//
// Har kun 0 dan boshlanadi (kechagi qoldiq olinmaydi):
//   Naqd  = kun oxirida kassada sanalgan naqd + kun davomidagi naqd chiqimlar - naqd boshqa kirim
//   Humo, Uzcard = terminal hisobotidagi jami (kun yopishda kiritiladi)
//   Click = kun davomida «Click to'lov» tugmasi bilan kiritilganlar (nasiya to'lovi Click orqali kelsa ham shu yerga kiritiladi)
//           + eski yozuvlarda «Click» usuli bilan belgilangan nasiya to'lovlari

export const METHODS = ["naqd", "humo", "uzcard", "click"] as const;
export type Method = (typeof METHODS)[number];
// Chiqim faqat kassadan (naqd) yoki Click orqali to'lanadi
export const EXPENSE_METHODS = ["naqd", "click"] as const;
export const METHOD_LABEL: Record<Method, string> = { naqd: "Naqd", humo: "Humo", uzcard: "Uzcard", click: "Click" };

export const EXPENSE_CATEGORIES = [
  ["tovar", "Tovar olindi"],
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
  sale: Record<Method, number>; // kun davomida kiritilgan savdo (Click to'lovlar)
  saleCnt: number;
}

// Kun davomida kiritiladigan savdo (Click to'lov) yozuvi: cash_entries.type='in', category='savdo'
export const SALE_CATEGORY = "savdo";

const asMethod = (m: string | null): Method => ((METHODS as readonly string[]).includes(m ?? "") ? (m as Method) : "naqd");

export function emptyDay(day: string): DayFlows {
  return { day, debt: 0, debtCnt: 0, pay: zero(), payCnt: 0, out: zero(), outCnt: 0, outByCategory: {}, inc: zero(), incCnt: 0, sale: zero(), saleCnt: 0 };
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
    } else if (r.kind === "in" && r.category === SALE_CATEGORY) {
      d.sale[meth] += r.total;
      d.saleCnt += r.cnt;
    } else if (r.kind === "in") {
      d.inc[meth] += r.total;
      d.incCnt += r.cnt;
    }
    m.set(r.day, d);
  }
  return m;
}

const sum = (r: Record<Method, number>) => r.naqd + r.humo + r.uzcard + r.click;

export interface Sales {
  naqd: number;
  uzcard: number;
  humo: number;
  click: number;
}

export interface DayResult {
  day: string;
  closed: boolean;
  sales: Sales | null; // yopilmagan kunda null
  total: number | null; // savdo = naqd + uzcard + humo + click
  click: number; // Click jami (kun davomida ham ma'lum)
  nasiya: number; // nasiyaga berildi (savdoga qo'shilmaydi)
  repaid: number; // nasiyadan qaytdi (savdo ichida)
  otherIn: number;
  expense: number;
  warnings: string[];
}

// Click: kun davomida kiritilgan Click to'lovlar + Click orqali to'langan nasiya
export const clickTotal = (f: DayFlows) => f.sale.click + f.pay.click;
// Naqd savdo: kechki sanoq + naqd chiqimlar - naqd boshqa kirim (kun 0 dan boshlanadi)
export const cashSales = (f: DayFlows, closingCash: number) => closingCash + f.out.naqd - f.inc.naqd;

export function computeDay(f: DayFlows, c: Closing | null | undefined): DayResult {
  const click = clickTotal(f);
  const base = {
    day: f.day,
    click,
    nasiya: f.debt,
    repaid: sum(f.pay),
    otherIn: sum(f.inc),
    expense: sum(f.out),
  };
  if (!c) return { ...base, closed: false, sales: null, total: null, warnings: [] };

  const warnings: string[] = [];
  const naqd = cashSales(f, c.closing_cash);
  if (naqd < 0) warnings.push("Naqd savdo manfiy chiqdi: kassa sanog'i yoki boshqa kirimlarni tekshiring");
  const sales: Sales = { naqd, uzcard: c.uzcard, humo: c.humo, click };
  return { ...base, closed: true, sales, total: naqd + c.uzcard + c.humo + click, warnings };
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
] as const;
export type SalesKey = (typeof SALES_SERIES)[number][0];
