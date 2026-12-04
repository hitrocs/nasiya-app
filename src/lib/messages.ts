// Xabar matnlari: sof funksiyalar (testlanadi). Server modullariga bog'liq emas.
import { fmt, fmtDate, fmtShortDate, fmtTime } from "./format";

export interface MessageInput {
  customerName: string;
  type: "debt" | "pay";
  amount: number;
  note?: string;
  date: string;
  balanceAfter: number; // manfiy = nasiya
}

export const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
const plain = (s: string) => s.replace(/[  ]/g, " ");

// SMS: qisqa va ASCII. Apostrof oddiy ' bo'lishi shart, aks holda SMS 70 belgilik (qimmat) bo'lib qoladi.
export function buildSmsText(i: MessageInput, shop: string): string {
  const head =
    i.type === "debt"
      ? `Nasiya +${fmt(i.amount)} so'm (${fmtShortDate(i.date)}).`
      : `To'lov ${fmt(i.amount)} so'm qabul qilindi (${fmtShortDate(i.date)}).`;
  const tail =
    i.balanceAfter < 0
      ? `Jami qarz: ${fmt(-i.balanceAfter)} so'm.`
      : i.balanceAfter > 0
        ? `Haqingiz: ${fmt(i.balanceAfter)} so'm.`
        : `Qarzingiz yo'q.`;
  return plain(`${shop}: ${firstName(i.customerName)}, ${head} ${tail}`);
}

export function buildTelegramText(i: MessageInput, shop: string): string {
  const title = i.type === "debt" ? "🔴 <b>Nasiya qo'shildi</b>" : "🟢 <b>To'lov qabul qilindi</b>";
  const lines = [
    title,
    `Mijoz: ${escHtml(i.customerName)}`,
    `Summa: <b>${fmt(i.amount)} so'm</b>`,
    `Sana: ${fmtDate(i.date)} ${fmtTime(i.date)}`,
  ];
  if (i.note) lines.push(`Izoh: ${escHtml(i.note)}`);
  lines.push("──────────");
  lines.push(
    i.balanceAfter < 0
      ? `Jami qarz: <b>${fmt(-i.balanceAfter)} so'm</b>`
      : i.balanceAfter > 0
        ? `Haqingiz: <b>${fmt(i.balanceAfter)} so'm</b>`
        : `Qarzingiz yo'q ✅`,
  );
  lines.push(`\n${escHtml(shop)}`);
  return lines.join("\n");
}
