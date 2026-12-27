// Ovozli kiritish: eshitilgan gapdan summa, turi, izoh va mijozni ajratish.
// Bu fayl hech narsa import qilmaydi (testlarda to'g'ridan ishlatiladi).

// ---------- Kirilldan lotinga va bir xil ko'rinishga keltirish ----------

const CYR: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "s", ч: "ch", ш: "sh", щ: "sh", ъ: "",
  ы: "i", ь: "", э: "e", ю: "yu", я: "ya", ў: "o'", қ: "q", ғ: "g'", ҳ: "h",
};

export function toLatin(s: string): string {
  let out = "";
  for (const ch of s) {
    const low = ch.toLowerCase();
    const t = CYR[low];
    if (t === undefined) out += ch;
    else out += ch === low ? t : t.charAt(0).toUpperCase() + t.slice(1);
  }
  return out;
}

/** Kichik harf, lotincha, apostroflarsiz, faqat harf/raqam. */
export function norm(s: string): string {
  return toLatin(s)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // ò, ĝ, ş, ü kabi belgilar
    .replace(/ı/g, "i") // turkcha nuqtasiz i
    .toLowerCase()
    .replace(/[ʻʼ‘’`´'"]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------- O'zbekcha sonlar ----------

const UNITS: Record<string, number> = {
  bir: 1, ikki: 2, ikk: 2, uch: 3, tort: 4, besh: 5, bes: 5, olti: 6, yetti: 7, etti: 7, sakkiz: 8, toqqiz: 9, toqiz: 9,
  on: 10, yigirma: 20, ottiz: 30, otiz: 30, qirq: 40, kirk: 40, ellik: 50, elik: 50, oltmish: 60, oltmush: 60,
  yetmish: 70, etmish: 70, sakson: 80, saksen: 80, toqson: 90, toksan: 90, nol: 0,
  // Model ba'zan o'zbekchani turkcha yozib yuboradi: "otuz bin" = o'ttiz ming
  iki: 2, uc: 3, dort: 4, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, yirmi: 20, otuz: 30, elli: 50,
  altmis: 60, yetmis: 70, seksen: 80, doksan: 90,
};
const MULT: Record<string, number> = { yuz: 100, ming: 1000, bin: 1000, milyon: 1_000_000, million: 1_000_000, mln: 1_000_000, milion: 1_000_000, milliard: 1_000_000_000 };

/** "mingga", "minglik", "ottizta" kabi qo'shimchalarni olib tashlab, son so'zini topadi. */
function numWord(tok: string): { kind: "unit" | "mult" | "half"; v: number } | null {
  const cands = [tok, tok.replace(/(ga|lik|ta|tasi|dan|ni)$/, ""), tok.replace(/(nchi|inchi)$/, "")];
  for (const c of cands) {
    if (c in UNITS) return { kind: "unit", v: UNITS[c] };
    if (c in MULT) return { kind: "mult", v: MULT[c] };
    if (c === "yarim") return { kind: "half", v: 0.5 };
  }
  return null;
}

function digitValue(tok: string): number | null {
  const m = tok.match(/^(\d+(?:\.\d{1,2})?)(ga|lik|ta|k)?$/);
  return m ? Number(m[1]) : null;
}

/** Bir qator son so'zlarini (yoki raqamlarni) bitta songa aylantiradi. */
export function wordsToNumber(tokens: string[]): number {
  let total = 0;
  let cur = 0;
  let any = false;
  for (const t of tokens) {
    const d = digitValue(t);
    if (d != null) {
      cur += d;
      any = true;
      continue;
    }
    const w = numWord(t);
    if (!w) continue;
    any = true;
    if (w.kind === "unit") cur += w.v;
    else if (w.kind === "half") cur = (cur || 0) + 0.5;
    else if (w.v === 100) cur = (cur || 1) * 100;
    else {
      total += (cur || 1) * w.v;
      cur = 0;
    }
  }
  return any ? Math.round(total + cur) : 0;
}

function isNumToken(tok: string): boolean {
  return digitValue(tok) != null || numWord(tok) != null;
}

// ---------- Gapni tahlil qilish ----------

const PAY_WORDS = ["tolov", "toladi", "tolab", "toladim", "tolayapti", "berdi", "qaytardi", "uzdi", "olib keldi", "kiritdi", "odedi", "odeme"];
const DEBT_WORDS = ["nasiya", "nasiyaga", "qarz", "qarzga", "yoz", "yozing", "yozib", "yozip", "yozvor", "yozvoring", "yaz", "borc", "veresiye"];
const FILLER = new Set([
  "som", "sum", "sumlik", "somlik", "somga", "yoz", "yozing", "yozib", "yozip", "qoy", "qoying", "yozvor", "yozvoring",
  "nasiya", "nasiyaga", "qarz", "qarzga", "tolov", "toladi", "tolab", "qildi", "qilib", "endi",
  "lira", "tl", "sum", "yaz", "odedi", "isci", "iscige", "iscinin",
]);
const TITLE_WORDS = new Set(["aka", "opa", "ishchi", "uka", "ota", "ona", "xola", "amaki", "domla", "brat", "kelin", "aya"]);

export interface Parsed {
  text: string; // eshitilgan gap
  amount: number; // 0 = eshitilmadi
  amountGuessed: boolean; // "ming" aytilmagan, biz qo'shdik
  type: "debt" | "pay" | null; // gapdan aniqlangan turi
  note: string;
  tokens: string[]; // ism qidirish uchun qolgan so'zlar (norm)
  worker: boolean; // "ishchi" so'zi bormi
}

export function parseUtterance(text: string): Parsed {
  const raw = toLatin(text).replace(/\s+/g, " ").trim();
  // Raqamlarni birlashtiramiz: "30 000" / "30.000" / "30,000" -> "30000"
  const joined = raw.replace(/(\d)[\s.,](?=\d{3}\b)/g, "$1");
  const words = joined.split(/\s+/).filter(Boolean);
  // "1,5 million" kabi kasr sonlar norm()dan oldin saqlab qolinadi
  const normed = words.map((w) => {
    const d = w.replace(/[!?;:]+$/g, "").match(/^(\d+)[.,](\d{1,2})$/);
    return d ? `${d[1]}.${d[2]}` : norm(w);
  });

  // Eng uzun son qatori = summa
  let best: [number, number] | null = null;
  for (let i = 0; i < normed.length; i++) {
    if (!normed[i] || !isNumToken(normed[i])) continue;
    let j = i;
    while (j + 1 < normed.length && normed[j + 1] && isNumToken(normed[j + 1])) j++;
    const len = j - i + 1;
    const val = wordsToNumber(normed.slice(i, j + 1));
    if (val > 0 && (!best || len > best[1] - best[0] + 1)) best = [i, j];
    i = j;
  }
  const run = best ? normed.slice(best[0], best[1] + 1) : [];
  let amount = run.length ? wordsToNumber(run) : 0;
  // "o'ttiz" deb, "ming"siz aytilsa: do'konda bu o'ttiz ming degani. Sotuvchiga alohida ko'rsatiladi.
  let amountGuessed = false;
  if (amount > 0 && amount < 1000 && !run.some((t) => numWord(t)?.kind === "mult")) {
    amount *= 1000;
    amountGuessed = true;
  }

  const lowAll = normed.join(" ");
  const pay = PAY_WORDS.some((w) => new RegExp(`\\b${w}\\b`).test(lowAll));
  const debt = DEBT_WORDS.some((w) => new RegExp(`\\b${w}\\b`).test(lowAll));
  const type: Parsed["type"] = pay && !debt ? "pay" : debt && !pay ? "debt" : null;
  const worker = normed.some((w) => w.startsWith("ishchi") || w.startsWith("isci"));

  // Summadan oldingi so'zlar odatda ism, keyingilari izoh
  const nameIdx: number[] = [];
  const noteWords: string[] = [];
  normed.forEach((w, i) => {
    if (!w) return;
    if (best && i >= best[0] && i <= best[1]) return;
    if (FILLER.has(w)) return;
    const base = stripSuffix(w);
    if (TITLE_WORDS.has(base)) return;
    if (best ? i < best[0] : nameIdx.length < 3) nameIdx.push(i);
    else noteWords.push(words[i].replace(/[.,!?;:]+$/g, ""));
  });
  // Summa aytilmagan bo'lsa: birinchi 1-3 so'z ism, qolgani izoh
  const tokens = nameIdx.map((i) => stripSuffix(normed[i])).filter((t) => t.length >= 2);
  const note = noteWords.join(" ").replace(/^[,.\s-]+/, "").trim();
  return { text: text.trim(), amount, amountGuessed, type, note: note.slice(0, 200), tokens, worker };
}

/** "Muhammadazizga", "Ismoilning", "akaga" -> asosiy so'z. */
export function stripSuffix(w: string): string {
  if (w.startsWith("isci")) return "ishchi"; // turkcha "işçi"
  return w.replace(/(larga|lardan|larning|ning|niki|dan|ga|ka|qa|ni|lar)$/, "") || w;
}

// ---------- Ism o'xshashligi ----------

export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const range = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const am = new Array(a.length).fill(false);
  const bm = new Array(b.length).fill(false);
  let m = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - range); j < Math.min(b.length, i + range + 1); j++) {
      if (bm[j] || a[i] !== b[j]) continue;
      am[i] = bm[j] = true;
      m++;
      break;
    }
  }
  if (!m) return 0;
  let t = 0;
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!am[i]) continue;
    while (!bm[k]) k++;
    if (a[i] !== b[k]) t++;
    k++;
  }
  const jaro = (m / a.length + m / b.length + (m - t / 2) / m) / 3;
  let p = 0;
  while (p < 4 && a[p] === b[p]) p++;
  return jaro + p * 0.1 * (1 - jaro);
}

export interface NameCandidate {
  id: string;
  name: string;
}

export interface Scored<T> {
  item: T;
  score: number;
}

/** Mijozlarni eshitilgan so'zlarga qarab baholaydi. */
/** Ism solishtirish uchun: h va x bir xil (Muhammad / Muxammad). */
const mk = (s: string) => s.replace(/h/g, "x");

/** Mijoz nomidagi so'zlar: "M aziz" / "M.ali" -> "muxammadaziz" / "muxammadali". */
export function nameParts(name: string): string[] {
  const raw = norm(name).split(" ").filter(Boolean);
  const parts: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    if ((raw[i] === "m" || raw[i] === "mux" || raw[i] === "muh") && raw[i + 1]) {
      parts.push("muhammad" + raw[i + 1]);
      i++;
      continue;
    }
    parts.push(raw[i]);
  }
  return parts.filter((p) => p.length >= 2 && !TITLE_WORDS.has(p) && !/^\d+$/.test(p)).map(mk);
}

export function rankCustomers<T extends NameCandidate>(heard: string[], worker: boolean, list: T[]): Scored<T>[] {
  if (!heard.length) return [];
  // "Muhammad Aziz" deb ikki so'z eshitilsa, qo'shilgan shakli ham sinab ko'riladi
  const base = heard.map(mk);
  const tokens = [...base, ...base.slice(1).map((t, i) => base[i] + t)];
  const out: Scored<T>[] = [];
  for (const c of list) {
    const parts = nameParts(c.name);
    if (!parts.length) continue;
    const bestFor = (p: string) => Math.max(...tokens.map((t) => jaroWinkler(t, p)));
    // Birinchi so'z (odatda ism) asosiy. Ikkinchi so'z ham aytilgan bo'lsa ("Jasur kia"), shu mijoz oldinga chiqadi.
    let score = bestFor(parts[0]);
    for (const p of parts.slice(1)) {
      const s = bestFor(p);
      if (s >= 0.85) score += 0.12 * s;
    }
    const isWorker = norm(c.name).includes("ishchi");
    if (worker && isWorker) score += 0.08;
    if (worker && !isWorker) score -= 0.04;
    out.push({ item: c, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Avtomatik tanlash: eng yaqini aniq va ikkinchisidan ancha oldinda bo'lsa. */
export function decide<T>(ranked: Scored<T>[]): { auto: T | null; choices: T[] } {
  const good = ranked.filter((r) => r.score >= 0.8);
  if (!good.length) return { auto: null, choices: [] };
  const [top, second] = good;
  if (top.score >= 0.92 && (!second || top.score - second.score >= 0.1)) return { auto: top.item, choices: [] };
  return { auto: null, choices: good.slice(0, 3).map((r) => r.item) };
}

/** Modelga beriladigan ismlar ro'yxati: "M aziz ishchi" -> "Muhammadaziz". Ishchilar oldinda. */
export function keywordNames(names: string[], max = 80): string[] {
  const out = new Map<string, number>();
  for (const n of names) {
    const raw = norm(n).split(" ").filter(Boolean);
    let first = raw[0] ?? "";
    if ((first === "m" || first === "muh" || first === "mux") && raw[1]) first = "muhammad" + raw[1];
    if (first.length < 3 || TITLE_WORDS.has(first) || /\d/.test(first)) continue;
    const word = first.charAt(0).toUpperCase() + first.slice(1);
    const w = n.toLowerCase().includes("ishchi") ? 2 : 1;
    out.set(word, Math.max(out.get(word) ?? 0, w));
  }
  return [...out.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([w]) => w);
}
