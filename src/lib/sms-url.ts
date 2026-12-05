// "beshchinor", "beshchinor.moizvonki.ru" yoki to'liq URL -> API manzili
export function moizvonkiBase(domainRaw: string): string {
  const d = domainRaw.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  const host = d.includes(".") ? d : `${d}.moizvonki.ru`;
  return `https://${host}/api/v1`;
}
