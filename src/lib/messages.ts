// Xabar matnlari: sof funksiyalar (testlanadi). Server modullariga bog'liq emas.
// SMS va Telegram bir xil mazmunda: Telegramda faqat formatlash va "Batafsil" tugmasi qo'shiladi.
import { fmt, fmtDate, fmtTime } from "./format";

export interface MessageInput {
  customerName: string;
  type: "debt" | "pay";
  amount: number;
  note?: string;
  date: string;
  balanceAfter: number; // manfiy = nasiya
}

export const SMS_MAX = 160;
// Havola qo'shilganda xabar baribir 2 qismli bo'ladi (bir qism 153 belgi): izoh shu ikki qismga sig'sa qo'shiladi
export const SMS_MAX_2 = 306;

export const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// "BESHCHINOR" -> "Beshchinor" (matnda shunday yoziladi)
export function shopTitle(shop: string): string {
  const s = shop.trim();
  return s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s;
}

const CYR: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", ғ: "g'", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", қ: "q", л: "l",
  м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ў: "o'", ф: "f", х: "x", ҳ: "h", ц: "ts", ч: "ch", ш: "sh",
  щ: "sh", ъ: "'", ы: "i", ь: "", э: "e", ю: "yu", я: "ya",
};

// SMS faqat oddiy lotin (GSM) belgilarda: aks holda bitta SMS 160 emas, 70 belgi bo'lib qoladi va narx oshadi.
export function smsSafe(s: string): string {
  return s
    .replace(/[  ]/g, " ")
    .replace(/[ʻʼ‘’`´]/g, "'")
    .replace(/[«»“”„]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[а-яёғқўҳ]/gi, (ch) => {
      const lo = ch.toLowerCase();
      const t = CYR[lo] ?? "";
      return ch === lo ? t : t.charAt(0).toUpperCase() + t.slice(1);
    })
    .replace(/[^\x20-\x7e\n]/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

interface Parts {
  head: string; // "Beshchinor do'koni:" (to'lovda) yoki bo'sh
  action: string; // asosiy jumla
  status: string; // qarz holati
}

// Mazmun bir joyda: SMS ham, Telegram ham shundan yig'iladi. {A} = summa, {B} = qoldiq (formatlash uchun belgilar).
function parts(i: MessageInput, shop: string): Parts {
  const s = shopTitle(shop);
  const b = i.balanceAfter;
  if (i.type === "debt") {
    return {
      head: "",
      action: `${s} do'konidan {A}lik xarid nasiyaga yozildi.`,
      status: b < 0 ? "Jami qarzingiz: {B}" : b > 0 ? "Haqqingiz: {B}" : "Qarzingiz yo'q.",
    };
  }
  return {
    head: `${s} do'koni:`,
    action: "{A} to'lovingiz qabul qilindi.",
    status:
      b < 0
        ? "Qolgan qarzingiz: {B}."
        : b > 0
          ? "Haqqingiz: {B}."
          : "Qarzingiz to'liq yopildi. Rahmat!",
  };
}

const money = (n: number) => `${fmt(n)} so'm`;
const when = (iso: string) => `${fmtDate(iso)} ${fmtTime(iso)}`;

// botLink: Telegramga ulanmagan mijozga shaxsiy bot havolasi (bosilsa tasdiqsiz ulanadi)
export function buildSmsText(i: MessageInput, shop: string, botLink?: string | null): string {
  const p = parts(i, shop);
  const fill = (t: string) => t.replace("{A}", money(i.amount)).replace("{B}", money(Math.abs(i.balanceAfter)));
  const body = i.type === "debt" ? `${fill(p.action)}\n${fill(p.status)}` : `${p.head}\n${fill(p.action)} ${fill(p.status)}`;
  const date = `Sana: ${when(i.date)}`;
  const base = smsSafe(body);
  const note = i.note ? smsSafe(i.note) : "";

  const link = botLink ? `\nTelegramda kuzating: ${botLink}` : "";
  const max = botLink ? SMS_MAX_2 : SMS_MAX;

  const withNote = `${base}\n\nIzoh: ${note}\n${date}${link}`;
  // Izoh sig'sa qo'shiladi, sig'masa butunlay tushib qoladi: SMS qismlari ko'paymasin
  return note && withNote.length <= max ? withNote : `${base}\n\n${date}${link}`;
}

export function buildTelegramText(i: MessageInput, shop: string): string {
  const p = parts(i, shop);
  const fill = (t: string) =>
    escHtml(t)
      .replace("{A}", `<b>${money(i.amount)}</b>`)
      .replace("{B}", `<b>${money(Math.abs(i.balanceAfter))}</b>`);
  const b = i.balanceAfter;
  const lines: string[] = [];
  if (i.type === "debt") {
    lines.push(`🛒 ${fill(p.action)}`);
    lines.push(`${b < 0 ? "💳" : b > 0 ? "💚" : "✅"} ${fill(p.status)}`);
  } else {
    lines.push(`🏪 <b>${escHtml(p.head)}</b>`);
    lines.push(`✅ ${fill(p.action)}`);
    lines.push(`${b < 0 ? "💳" : b > 0 ? "💚" : "🎉"} ${fill(p.status)}`);
  }
  lines.push("");
  if (i.note) lines.push(`📝 Izoh: ${escHtml(i.note)}`);
  lines.push(`🗓 Sana: ${when(i.date)}`);
  return lines.join("\n");
}
