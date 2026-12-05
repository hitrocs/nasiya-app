// Mijoz statusi: to'lov intizomiga qarab avtomatik, admin esa qo'lda o'zgartira oladi.
// Sof funksiyalar: brauzerda ham, serverda ham, testda ham ishlaydi.
import { debtAgeDays } from "./debt";

export type StatusKey = "ishonchli" | "oddiy" | "kechiktiradi" | "xavfli" | "nasiya_yoq" | "mashennik";
export type ManualStatus = "ishonchli" | "oddiy" | "nasiya_yoq" | "mashennik";
export const MANUAL_STATUSES: ManualStatus[] = ["ishonchli", "oddiy", "nasiya_yoq", "mashennik"];

// Nasiya berishda nima bo'ladi
export type Gate = "ok" | "confirm" | "confirm_strong" | "staff_block" | "block";

export const STATUS: Record<StatusKey, { label: string; gate: Gate; badge: string; hint: string }> = {
  ishonchli: {
    label: "Ishonchli",
    gate: "ok",
    badge: "bg-brand-50 text-brand-700 ring-brand-200",
    hint: "O'z vaqtida to'laydi",
  },
  oddiy: { label: "Oddiy", gate: "ok", badge: "bg-slate-100 text-slate-600 ring-slate-200", hint: "" },
  kechiktiradi: {
    label: "Kechiktiradi",
    gate: "confirm",
    badge: "bg-accent-50 text-accent-800 ring-accent-200",
    hint: "30 kundan ortiq to'lamagan",
  },
  xavfli: {
    label: "Xavfli",
    gate: "confirm_strong",
    badge: "bg-debt-50 text-debt-700 ring-debt-200",
    hint: "60 kundan ortiq to'lamagan",
  },
  nasiya_yoq: {
    label: "Nasiya berilmaydi",
    gate: "staff_block",
    badge: "bg-debt-600 text-white ring-debt-700",
    hint: "Admin nasiyani to'xtatgan",
  },
  mashennik: {
    label: "Mashennik",
    gate: "block",
    badge: "bg-slate-900 text-white ring-slate-900",
    hint: "Nasiya umuman berilmaydi",
  },
};

export interface StatusInput {
  balance: number;
  last_pay: string | null;
  first_txn: string | null;
  pay_count: number;
  status_override?: string | null;
}

// Avtomatik qoida:
//  - qarz 60+ kun to'lanmagan -> xavfli;  30+ kun -> kechiktiradi
//  - qarzi yo'q va avval to'lagan, yoki qarzi yangi (30 kundan kam) va 2+ marta to'lagan -> ishonchli
//  - qolganlar -> oddiy
export function autoStatus(c: StatusInput, now = Date.now()): StatusKey {
  const age = debtAgeDays(c, now);
  if (age != null && age >= 60) return "xavfli";
  if (age != null && age >= 30) return "kechiktiradi";
  if (c.balance >= 0 && c.pay_count >= 1) return "ishonchli";
  if (c.balance < 0 && c.pay_count >= 2) return "ishonchli";
  return "oddiy";
}

export function customerStatus(c: StatusInput, now = Date.now()): StatusKey {
  const o = c.status_override;
  if (o && (MANUAL_STATUSES as string[]).includes(o)) return o as StatusKey;
  return autoStatus(c, now);
}

export const isManual = (c: { status_override?: string | null }) => !!c.status_override;

// Nasiya berish mumkinmi? Admin "nasiya berilmaydi" mijozga tasdiq bilan bera oladi, mashennikka hech kim bera olmaydi.
export function debtGate(status: StatusKey, role: "admin" | "staff"): "ok" | "confirm" | "confirm_strong" | "block" {
  const g = STATUS[status].gate;
  if (g === "block") return "block";
  if (g === "staff_block") return role === "admin" ? "confirm_strong" : "block";
  return g;
}
