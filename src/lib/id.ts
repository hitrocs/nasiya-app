// Brauzerda ham xavfsiz ishlaydi (http sahifada randomUUID bo'lmasligi mumkin)
export function newId(): string {
  const c = typeof crypto !== "undefined" ? crypto : undefined;
  if (c && "randomUUID" in c) return c.randomUUID();
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
}
