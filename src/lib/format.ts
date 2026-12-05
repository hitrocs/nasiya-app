// Server va brauzerda bir xil ishlaydi (gidratsiya farqi bo'lmasligi uchun Intl'ga tayanmaymiz).

export const TZ = "Asia/Tashkent";
const TZ_OFFSET_MS = 5 * 3_600_000; // O'zbekistonda yozgi/qishki vaqt yo'q: doim UTC+5
const NBSP = " ";

export function fmt(n: number | string | null | undefined): string {
  const v = Math.round(Number(n) || 0);
  const s = Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return v < 0 ? "-" + s : s;
}

// nasiya = qizil "−", haqdor = yashil "+"
export function signed(n: number): string {
  return (n > 0 ? "+" : n < 0 ? "−" : "") + fmt(Math.abs(n));
}

export function balanceTone(n: number): "debt" | "credit" | "zero" {
  return n < 0 ? "debt" : n > 0 ? "credit" : "zero";
}

export function balanceText(n: number): string {
  if (n < 0) return `Nasiya: −${fmt(-n)} so'm`;
  if (n > 0) return `Haqdor: +${fmt(n)} so'm`;
  return "Qarzi yo'q";
}

// ---- Vaqt (Asia/Tashkent) ----
function tz(d: Date) {
  const s = new Date(d.getTime() + TZ_OFFSET_MS);
  return {
    y: s.getUTCFullYear(),
    m: s.getUTCMonth(),
    d: s.getUTCDate(),
    hh: s.getUTCHours(),
    mm: s.getUTCMinutes(),
  };
}
const p2 = (n: number) => String(n).padStart(2, "0");

export function fmtDate(iso: string | Date): string {
  const t = tz(new Date(iso));
  return `${p2(t.d)}.${p2(t.m + 1)}.${t.y}`;
}
export function fmtTime(iso: string | Date): string {
  const t = tz(new Date(iso));
  return `${p2(t.hh)}:${p2(t.mm)}`;
}
export function fmtDateTime(iso: string | Date): string {
  return `${fmtDate(iso)} ${fmtTime(iso)}`;
}
export function fmtShortDate(iso: string | Date): string {
  const t = tz(new Date(iso));
  return `${p2(t.d)}.${p2(t.m + 1)}`;
}

// Toshkent kunining boshlanishi (UTC instant sifatida)
export function dayStart(d: Date, addDays = 0): Date {
  const t = tz(d);
  return new Date(Date.UTC(t.y, t.m, t.d + addDays) - TZ_OFFSET_MS);
}

export type RangeKey = "today" | "yesterday" | "week" | "month" | "prevmonth" | "all" | "custom";

export interface DateRange {
  key: RangeKey;
  from: Date;
  to: Date; // chegara kiritilmaydi: [from, to)
  label: string;
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;

function parseYmd(s: string): Date | null {
  if (!YMD.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) - TZ_OFFSET_MS);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function resolveRange(key: string | undefined, fromStr?: string, toStr?: string, now = new Date()): DateRange {
  const today = dayStart(now);
  if (key === "yesterday") return { key: "yesterday", from: dayStart(now, -1), to: today, label: "Kecha" };
  if (key === "week") return { key: "week", from: dayStart(now, -6), to: dayStart(now, 1), label: "7 kun" };
  if (key === "month") {
    const t = tz(now);
    return {
      key: "month",
      from: new Date(Date.UTC(t.y, t.m, 1) - TZ_OFFSET_MS),
      to: new Date(Date.UTC(t.y, t.m + 1, 1) - TZ_OFFSET_MS),
      label: "Shu oy",
    };
  }
  if (key === "prevmonth") {
    const t = tz(now);
    return {
      key: "prevmonth",
      from: new Date(Date.UTC(t.y, t.m - 1, 1) - TZ_OFFSET_MS),
      to: new Date(Date.UTC(t.y, t.m, 1) - TZ_OFFSET_MS),
      label: "O'tgan oy",
    };
  }
  if (key === "all") return { key: "all", from: new Date(0), to: new Date("2100-01-01T00:00:00Z"), label: "Hammasi" };
  if (key === "custom") {
    const f = fromStr ? parseYmd(fromStr) : null;
    if (f) {
      let t = toStr ? parseYmd(toStr) : null;
      let a = f;
      if (t && t < a) [a, t] = [t, a]; // teskari kiritilsa almashtiriladi
      const end = new Date((t ?? a).getTime() + 86_400_000);
      const label = t && t > a ? `${fmtDate(a)} – ${fmtDate(t)}` : fmtDate(a);
      return { key: "custom", from: a, to: end, label };
    }
  }
  return { key: "today", from: today, to: dayStart(now, 1), label: "Bugun" };
}

// ---- Telefon ----
export function phoneDigits(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\D/g, "");
}

// "+998 90 123 45 67" (eski sayt bilan bir xil ko'rinish)
export function formatPhone(raw: string | null | undefined): string {
  let d = phoneDigits(raw);
  if (d.startsWith("998")) d = d.slice(3);
  d = d.slice(0, 9);
  let o = "+998";
  if (d.length > 0) o += " " + d.slice(0, 2);
  if (d.length > 2) o += " " + d.slice(2, 5);
  if (d.length > 5) o += " " + d.slice(5, 7);
  if (d.length > 7) o += " " + d.slice(7, 9);
  return o;
}

// To'liq (12 raqam: 998 + 9) bo'lsa true
export function isValidPhone(raw: string | null | undefined): boolean {
  const d = phoneDigits(raw);
  return d.length === 12 && d.startsWith("998");
}

// SMS / Telegram uchun: +998901234567
export function toE164(raw: string | null | undefined): string | null {
  return isValidPhone(raw) ? "+" + phoneDigits(raw) : null;
}

export function parseAmount(raw: string | number): number {
  const n = typeof raw === "number" ? raw : parseInt(String(raw).replace(/\D/g, ""), 10);
  return Number.isSafeInteger(n) && n > 0 && n <= 1_000_000_000_000 ? n : 0;
}

// Mijoz ID: 482913 -> "482 913"
export const formatCode = (code: number | null | undefined) => (code ? `${String(code).slice(0, 3)} ${String(code).slice(3)}` : "");

// Qisqa summa: 1 250 000 -> "1,3 mln", 800 000 -> "800 ming"
export function shortSum(n: number): string {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${(n / 1_000_000).toFixed(a >= 10_000_000 ? 0 : 1).replace(".", ",")} mln`;
  if (a >= 1_000) return `${Math.round(n / 1_000)} ming`;
  return String(n);
}
