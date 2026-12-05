import { db } from "@/lib/supabase";
import { env } from "@/lib/env";
import { fmt, fmtDate, fmtTime, phoneDigits } from "@/lib/format";
import { customersByChat, customersByPhone } from "@/lib/queries";
import { cabinetInlineButton, cabinetUrl, esc, tgSend } from "@/lib/telegram";
import type { CustomerRow } from "@/lib/types";

export const dynamic = "force-dynamic";

interface TgMessage {
  chat: { id: number; type: string };
  from?: { id: number; first_name?: string };
  text?: string;
  contact?: { phone_number: string; user_id?: number };
}

const BTN = {
  cabinet: "🏠 Kabinet",
  debt: "💰 Qarzim",
  history: "📜 Tarix",
  notifyOn: "🔔 Xabarnomani yoqish",
  notifyOff: "🔕 Xabarnomani o'chirish",
};

function menu(notifyOn: boolean) {
  return {
    reply_markup: {
      keyboard: [[{ text: BTN.cabinet }], [{ text: BTN.debt }, { text: BTN.history }], [{ text: notifyOn ? BTN.notifyOff : BTN.notifyOn }]],
      resize_keyboard: true,
      is_persistent: true,
    },
  };
}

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
  const v = b < 0 ? `Qarzingiz: <b>${fmt(-b)} so'm</b>` : b > 0 ? `Haqingiz: <b>${fmt(b)} so'm</b>` : "Qarzingiz yo'q ✅";
  return `${esc(c.name)}\n${v}`;
}

const notifyState = (list: CustomerRow[]) => list.some((c) => c.tg_notify);

async function needPhone(chatId: number) {
  return tgSend(chatId, "Avval do'kondagi telefon raqamingizni yuboring.", ASK_PHONE);
}

async function showDebt(chatId: number) {
  const list = await customersByChat(chatId);
  if (!list.length) return needPhone(chatId);
  const total = list.reduce((s, c) => s + c.balance, 0);
  const body = list.map(balanceLine).join("\n\n");
  const foot =
    list.length > 1
      ? `\n\n──────────\nJami: <b>${total < 0 ? "qarz " + fmt(-total) : total > 0 ? "haq " + fmt(total) : "0"} so'm</b>`
      : "";
  return tgSend(chatId, `💰 <b>Hisobingiz</b>\n\n${body}${foot}`, cabinetInlineButton("Batafsil: kabinet"));
}

async function showHistory(chatId: number) {
  const list = await customersByChat(chatId);
  if (!list.length) return needPhone(chatId);
  const { data } = await db()
    .from("customer_txns")
    .select("type,amount,note,date")
    .in("customer_id", list.map((c) => c.id))
    .not("deleted", "is", true)
    .order("date", { ascending: false })
    .limit(10);
  if (!data?.length) return tgSend(chatId, "Hali amallar yo'q.", menu(notifyState(list)));
  const lines = data.map((t) => {
    const sign = t.type === "debt" ? "🔴 −" : "🟢 +";
    return `${sign}${fmt(Number(t.amount))} so'm · ${fmtDate(t.date)} ${fmtTime(t.date)}${t.note ? " · " + esc(String(t.note)) : ""}`;
  });
  return tgSend(chatId, `📜 <b>Oxirgi 10 ta amal</b>\n\n${lines.join("\n")}`, cabinetInlineButton("Butun tarix: kabinet"));
}

async function openCabinet(chatId: number) {
  const list = await customersByChat(chatId);
  if (!list.length) return needPhone(chatId);
  if (!cabinetUrl()) return tgSend(chatId, "Kabinet hozircha sozlanmagan.");
  return tgSend(chatId, "Shaxsiy kabinetingizni ochish uchun tugmani bosing 👇", cabinetInlineButton());
}

async function setNotify(chatId: number, on: boolean) {
  const list = await customersByChat(chatId);
  if (!list.length) return needPhone(chatId);
  await db().from("customers").update({ tg_notify: on }).eq("tg_chat_id", chatId);
  return tgSend(
    chatId,
    on
      ? "🔔 Xabarnoma yoqildi. Har bir nasiya va to'lov haqida xabar olasiz."
      : "🔕 Xabarnoma o'chirildi. Hisobingizni kabinetda ko'rishingiz mumkin.",
    menu(on),
  );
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
      `Bu raqam (${esc("+" + digits)}) do'kon mijozlari ro'yxatida topilmadi.\n\nDo'konga kelganingizda sotuvchidan raqamingizni kiritishni so'rang, keyin /start ni qayta bosing.`,
      { reply_markup: { remove_keyboard: true } },
    );
  }
  await db()
    .from("customers")
    .update({ tg_chat_id: chatId, tg_linked_at: new Date().toISOString(), tg_notify: true })
    .in("id", found.map((x) => x.id));
  const body = found.map(balanceLine).join("\n\n");
  await tgSend(chatId, `✅ <b>Ulandi!</b> Endi nasiya va to'lovlar haqida xabarlar shu yerga keladi.\n\n${body}`, menu(true));
  return tgSend(chatId, "Butun tarix va hisob-kitob shaxsiy kabinetingizda:", cabinetInlineButton());
}

async function handle(msg: TgMessage) {
  if (msg.chat.type !== "private") return;
  const chatId = msg.chat.id;
  if (msg.contact) return linkByContact(msg);

  const text = (msg.text ?? "").trim();
  const cmd = text.split(/[\s@]/)[0].toLowerCase();

  if (cmd === "/start") {
    const linked = await customersByChat(chatId);
    if (linked.length) {
      await tgSend(chatId, `Assalomu alaykum${msg.from?.first_name ? ", " + esc(msg.from.first_name) : ""}! 👋`, menu(notifyState(linked)));
      return showDebt(chatId);
    }
    return tgSend(
      chatId,
      `Assalomu alaykum! 👋\n<b>${esc(env.shopName())}</b> mijozlar botiga xush kelibsiz.\n\nBu yerda qarzingizni ko'rasiz va har bir nasiya hamda to'lov haqida xabar olasiz. Boshlash uchun do'kondagi telefon raqamingizni yuboring 👇`,
      ASK_PHONE,
    );
  }
  if (text === BTN.cabinet || cmd === "/kabinet") return openCabinet(chatId);
  if (text === BTN.debt || cmd === "/qarz") return showDebt(chatId);
  if (text === BTN.history || cmd === "/tarix") return showHistory(chatId);
  if (text === BTN.notifyOff || cmd === "/stop") return setNotify(chatId, false);
  if (text === BTN.notifyOn) return setNotify(chatId, true);
  if (cmd === "/xabarnoma") {
    const list = await customersByChat(chatId);
    if (!list.length) return needPhone(chatId);
    return setNotify(chatId, !notifyState(list));
  }

  const list = await customersByChat(chatId);
  return list.length
    ? tgSend(chatId, "Quyidagi tugmalardan foydalaning 👇", menu(notifyState(list)))
    : needPhone(chatId);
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
