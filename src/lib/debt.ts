// Qarz nazorati: sof funksiyalar (brauzerda ham, serverda ham, testda ham).

export const OVERDUE_DAYS = 30; // shundan keyin "muddati o'tgan"
export const DANGER_DAYS = 60; // shundan keyin "xavfli"

// Qarz yoshi: oxirgi to'lovdan beri; umuman to'lamagan bo'lsa, birinchi amaldan beri. Qarzi yo'q bo'lsa null.
export function debtAgeDays(
  c: { balance: number; last_pay: string | null; first_txn: string | null },
  now = Date.now(),
): number | null {
  if (c.balance >= 0) return null;
  const ref = c.last_pay ?? c.first_txn;
  if (!ref) return null;
  const t = Date.parse(ref);
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 86_400_000)) : null;
}

export type AgeLevel = "ok" | "overdue" | "danger";

export function ageLevel(days: number | null): AgeLevel {
  if (days == null || days < OVERDUE_DAYS) return "ok";
  return days < DANGER_DAYS ? "overdue" : "danger";
}

// Mijozning amaldagi limiti: o'ziniki, bo'lmasa umumiy. null = cheklanmagan.
export function effectiveLimit(own: number | null | undefined, fallback: number | null | undefined): number | null {
  if (typeof own === "number" && own > 0) return own;
  if (typeof fallback === "number" && fallback > 0) return fallback;
  return null;
}

// Yangi nasiyadan keyin qarz limitdan oshadimi?
export function exceedsLimit(balance: number, newDebt: number, limit: number | null): { exceeds: boolean; debtAfter: number } {
  const debtAfter = Math.max(0, -(balance - newDebt));
  return { exceeds: limit != null && debtAfter > limit, debtAfter };
}
