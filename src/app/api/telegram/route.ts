import { db } from "@/lib/supabase";
import { env } from "@/lib/env";
import { fmt, fmtDate, fmtTime, phoneDigits } from "@/lib/format";
import { customersByChat, customersByPhone } from "@/lib/queries";
import { esc, tgSend } from "@/lib/telegram";
import type { CustomerRow } from "@/lib/types";

export const dynamic = "force-dynamic";

interface TgMessage {
  chat: { id: number; type: string };
  from?: { id: number };
  text?: string;
  contact?: { phone_number: string; user_id?: number };
}

const MENU = {
  reply_markup: {
    keyboard: [[{ text: "💰 Qarzim" }, { text: "📜 Tarix" }], [{ text: "🔕 Xabarnomani o'chirish" }]],
    resize_keyboard: true,
  },
};
const ASK_PHONE = {
  reply_markup: {
    keyboard: [[{ text: "📱 Raqamni yuborish", request_contact: true }]],
    resize_keyboard: true,
    one_time_keyboard: true,
  },
};

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function balanceLine(c: CustomerRow) {
  const b = c.balance;
  const v = b < 0 ? `Qarz: <b>${fmt(-b)} so'm</b>` : b > 0 ? `Haqingiz: <b>${fmt(b)} so'm</b>` : "Qarzingiz yo'q ✅";
  return `${esc(c.name)}\n${v}`;
}

async function showDebt(chatId: number) {
  const list = await customersByChat(chatId);
  if (!list.length) return tgSend(chatId, "Avval telefon raqamingizni yuboring.", ASK_PHONE);
  const total = list.reduce((s, c) => s + c.balance, 0);
  const body = list.map(balanceLine).join("\n\n");
  const foot = list.length > 1 ? `\n\n──────────\nJami: <b>${total < 0 ? "qarz " + fmt(-total) : total > 0 ? "haq " + fmt(total) : "0"} so'm</b>` : "";
  return tgSend(chatId, `💰 <b>Hisobingiz</b>\n\n${body}${foot}\n\n${esc(env.shopName())}`, MENU);
}

async function showHistory(chatId: number) {
  const list = await customersByChat(chatId);
  if (!list.length) return tgSend(chatId, "Avval telefon raqamingizni yuboring.", ASK_PHONE);
  const { data } = await db()
    .from("customer_txns")
    .select("type,amount,note,date")
    .in("customer_id", list.map((c) => c.id))
    .eq("deleted", false)
    .order("date", { ascending: false })
    .limit(10);
  if (!data?.length) return tgSend(chatId, "Hali amallar yo'q.", MENU);
  const lines = data.map((t) => {
    const sign = t.type === "debt" ? "🔴 −" : "🟢 +";
    return `${sign}${fmt(Number(t.amount))} so'm · ${fmtDate(t.date)} ${fmtTime(t.date)}${t.note ? " · " + esc(String(t.note)) : ""}`;
  });
  return tgSend(chatId, `📜 <b>Oxirgi amallar</b>\n\n${lines.join("\n")}`, MENU);
}

async function linkByContact(msg: TgMessage) {
  const chatId = msg.chat.id;
  const c = msg.contact!;
  // Faqat o'z raqamini yuborgan odam ulanadi (boshqaning kontaktini yuborib bo'lmaydi)
  if (!msg.from || c.user_id !== msg.from.id) {
    return tgSend(chatId, "Iltimos, pastdagi tugma orqali o'zingizning raqamingizni yuboring.", ASK_PHONE);
  }
  let digits = phoneDigits(c.phone_number);
  if (digits.length === 9) digits = "998" + digits;
  const found = await customersByPhone(digits);
  if (!found.length) {
    return tgSend(
      chatId,
      `Bu raqam (${esc("+" + digits)}) do'kon mijozlari ro'yxatida topilmadi. Do'konga murojaat qilib, raqamingizni qo'shtiring.`,
    );
  }
  await db()
    .from("customers")
    .update({ tg_chat_id: chatId, tg_linked_at: new Date().toISOString() })
    .in("id", found.map((x) => x.id));
  const body = found.map(balanceLine).join("\n\n");
  return tgSend(
    chatId,
    `✅ Ulandi! Endi nasiya va to'lovlar haqida xabarlar shu yerga keladi.\n\n${body}`,
    MENU,
  );
}

async function handle(msg: TgMessage) {
  if (msg.chat.type !== "private") return;
  const chatId = msg.chat.id;
  if (msg.contact) return linkByContact(msg);

  const text = (msg.text ?? "").trim();
  if (text === "/start" || text.startsWith("/start ")) {
    const linked = await customersByChat(chatId);
    if (linked.length) return showDebt(chatId);
    return tgSend(
      chatId,
      `Assalomu alaykum! 👋\n<b>${esc(env.shopName())}</b> mijozlar botiga xush kelibsiz.\n\nNasiya va to'lovlaringiz haqida xabar olish uchun do'kondagi telefon raqamingizni yuboring.`,
      ASK_PHONE,
    );
  }
  if (text === "💰 Qarzim" || text === "/qarz") return showDebt(chatId);
  if (text === "📜 Tarix" || text === "/tarix") return showHistory(chatId);
  if (text === "🔕 Xabarnomani o'chirish" || text === "/stop") {
    await db().from("customers").update({ tg_chat_id: null }).eq("tg_chat_id", chatId);
    return tgSend(chatId, "Xabarnoma o'chirildi. Qayta yoqish uchun /start ni bosing.", { reply_markup: { remove_keyboard: true } });
  }
  return tgSend(chatId, "Quyidagi tugmalardan foydalaning.", (await customersByChat(chatId)).length ? MENU : ASK_PHONE);
}

export async function POST(req: Request) {
  const secret = env.tgSecret();
  const given = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!secret || !safeEqual(given, secret)) return new Response("forbidden", { status: 403 });

  const update = (await req.json().catch(() => null)) as { message?: TgMessage } | null;
  if (update?.message) {
    try {
      await handle(update.message);
    } catch (e) {
      console.error("telegram handler", e);
    }
  }
  // Telegram'ga doim 200: aks holda u xabarni qayta-qayta yuboradi
  return Response.json({ ok: true });
}
