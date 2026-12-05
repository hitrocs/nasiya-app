// Xodim o'zi kiritgan amalni shu vaqt ichida o'chira oladi (xatoni tuzatish uchun).
export const STAFF_DELETE_WINDOW_MS = 15 * 60_000;

export function canStaffDelete(
  login: string,
  row: { created_by?: string | null; created_at?: string | null },
  now = Date.now(),
): boolean {
  if (!row.created_by || row.created_by !== login || !row.created_at) return false;
  const t = Date.parse(row.created_at);
  return Number.isFinite(t) && now - t <= STAFF_DELETE_WINDOW_MS;
}
