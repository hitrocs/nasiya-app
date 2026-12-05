// Kunlik hisobot matni (Telegram HTML). Sof funksiya: testlanadi.
import { fmt } from "./format";
import { escHtml } from "./messages";

export interface DailyReportData {
  shop: string;
  dateLabel: string; // 05.12.2026
  debt: { cnt: number; sum: number };
  pay: { cnt: number; sum: number };
  cash: { inCnt: number; inSum: number; outCnt: number; outSum: number };
  totalDebt: number;
  debtors: number;
  overdue: { days: number; cnt: number; sum: number };
  phones: { withPhone: number; customers: number; addedToday: number; tgLinked: number };
  staff: { login: string; debtCnt: number; debtSum: number; payCnt: number; paySum: number }[];
  topDebt: { name: string; sum: number }[];
  overLimit: { name: string; amount: number }[];
  risky?: { name: string; amount: number; status: string }[]; // ogohlantirishga qaramay berilgan nasiya
}

const m = (n: number) => `${fmt(n)} so'm`;

export function formatDailyReport(d: DailyReportData): string {
  const net = d.debt.sum - d.pay.sum; // bugun qarz qanchaga o'zgardi
  const L: string[] = [];
  L.push(`📊 <b>${escHtml(d.shop)}: kunlik hisobot</b>`);
  L.push(`🗓 ${d.dateLabel}`);
  L.push("");
  L.push(`🛒 Nasiya: <b>${m(d.debt.sum)}</b> (${d.debt.cnt} ta)`);
  L.push(`✅ To'lov: <b>${m(d.pay.sum)}</b> (${d.pay.cnt} ta)`);
  L.push(`💰 Kassa: kirim <b>${m(d.cash.inSum)}</b>, chiqim <b>${m(d.cash.outSum)}</b>`);
  L.push("");
  L.push(`📈 Jami qarz: <b>${m(d.totalDebt)}</b> (${d.debtors} ta qarzdor)`);
  L.push(`${net > 0 ? "🔺" : net < 0 ? "🔻" : "➖"} Bugun qarz ${net > 0 ? "oshdi" : net < 0 ? "kamaydi" : "o'zgarmadi"}${net ? `: <b>${m(Math.abs(net))}</b>` : ""}`);
  L.push(`⏰ ${d.overdue.days}+ kun to'lamagan: <b>${d.overdue.cnt} ta</b>, ${m(d.overdue.sum)}`);

  if (d.overLimit.length) {
    L.push("");
    L.push(`⚠️ <b>Limitdan oshib yozilgan: ${d.overLimit.length} ta</b>`);
    for (const x of d.overLimit.slice(0, 5)) L.push(`• ${escHtml(x.name)}: ${m(x.amount)}`);
  }

  if (d.risky?.length) {
    L.push("");
    L.push(`🚩 <b>Ogohlantirishga qaramay berilgan nasiya: ${d.risky.length} ta</b>`);
    for (const x of d.risky.slice(0, 5)) L.push(`• ${escHtml(x.name)} (${escHtml(x.status)}): ${m(x.amount)}`);
  }

  if (d.topDebt.length) {
    L.push("");
    L.push("🔝 <b>Bugun eng ko'p nasiya olganlar</b>");
    d.topDebt.slice(0, 3).forEach((x, i) => L.push(`${i + 1}. ${escHtml(x.name)}: ${m(x.sum)}`));
  }

  if (d.staff.length) {
    L.push("");
    L.push("👥 <b>Kim berdi / qabul qildi</b>");
    for (const s of d.staff) {
      const parts = [];
      if (s.debtCnt) parts.push(`${s.debtCnt} nasiya (${fmt(s.debtSum)})`);
      if (s.payCnt) parts.push(`${s.payCnt} to'lov (${fmt(s.paySum)})`);
      const who = s.login === "—" ? "eski sayt orqali" : escHtml(s.login);
      L.push(`• ${who}: ${parts.join(", ") || "amal yo'q"}`);
    }
  }

  L.push("");
  const pct = d.phones.customers ? Math.round((d.phones.withPhone / d.phones.customers) * 100) : 0;
  L.push(
    `📱 Raqam bor: <b>${d.phones.withPhone}/${d.phones.customers}</b> (${pct}%)${d.phones.addedToday ? `, bugun +${d.phones.addedToday}` : ""}`,
  );
  L.push(`🤖 Botga ulangan: ${d.phones.tgLinked} ta`);
  return L.join("\n");
}
