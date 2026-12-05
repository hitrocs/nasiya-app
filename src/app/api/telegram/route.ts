import { db } from "@/lib/supabase";
import { env } from "@/lib/env";
import { fmt, fmtDate, fmtTime, phoneDigits } from "@/lib/format";
import { customersByChat, customersByPhone } from "@/lib/queries";
import { cabinetInlineButton, cabinetUrl, esc, tgSend } from "@/lib/telegram";
import { parseAdminLinkCode } from "@/lib/report";
import type { CustomerRow } from "@/lib/types";

export const dynamic = "force-dynamic";

interface TgMessage {
  chat: { id: number; type: string };
  from?: { id: number; first_name?: string };
  text?: string;
  contact?: { phone_number: string; user_id?: number };
}

// Pastki klaviatura ishlatilmaydi. Kabinet chat menyusidagi tugma va xabar ostidagi tugma orqali ochiladi.
const NO_KEYBOARD = { reply_markup: { remove_keyboard: true } };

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
  return tgSend(chatId, `💰 <b>Hisobingiz</b>\n\n${body}${foot}`, cabinetInlineButton("Batafsil", "nasiya"));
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
  if (!data?.length) return tgSend(chatId, "Hali amallar yo'q.", cabinetInlineButton());
  const lines = data.map((t) => {
    const sign = t.type === "debt" ? "🔴 −" : "🟢 +";
    return `${sign}${fmt(Number(t.amount))} so'm · ${fmtDate(t.date)} ${fmtTime(t.date)}${t.note ? " · " + esc(String(t.note)) : ""}`;
  });
  return tgSend(chatId, `📜 <b>Oxirgi 10 ta amal</b>\n\n${lines.join("\n")}`, cabinetInlineButton("Butun tarix", "nasiya"));
}

async function openCabinet(chatId: number) {
  const list = await customersByChat(chatId);
  if (!list.length) return needPhone(chatId);
  if (!cabinetUrl()) return tgSend(chatId, "Kabinet hozircha sozlanmagan.");
  return tgSend(chatId, "Shaxsiy kabinetingizni ochish uchun tugmani bosing 👇", cabinetInlineButton());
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
    .update({ tg_chat_id: chatId, tg_linked_at: new Date().toISOString() })
    .in("id", found.map((x) => x.id));
  const body = found.map(balanceLine).join("\n\n");
  await tgSend(chatId, `✅ <b>Ulandi!</b> Endi nasiya va to'lovlar haqida xabarlar shu yerga keladi.\n\n${body}`, NO_KEYBOARD);
  return tgSend(chatId, "Shaxsiy kabinetingiz tayyor 👇", cabinetInlineButton());
}

async function handle(msg: TgMessage) {
  if (msg.chat.type !== "private") return;
  const chatId = msg.chat.id;
  if (msg.contact) return linkByContact(msg);

  const text = (msg.text ?? "").trim();
  const cmd = text.split(/[\s@]/)[0].toLowerCase();

  // Admin kunlik hisobotni ulayapti: /start adm_<kod>
  if (cmd === "/start" && text.split(/\s+/)[1]?.startsWith("adm_")) {
    const uid = parseAdminLinkCode(text.split(/\s+/)[1]);
    if (!uid) return tgSend(chatId, "Havola noto'g'ri yoki eskirgan. Saytdagi Sozlamalardan qayta oching.");
    const { data } = await db()
      .from("app_users")
      .update({ tg_chat_id: chatId, tg_linked_at: new Date().toISOString() })
      .eq("id", uid)
      .eq("role", "admin")
      .eq("active", true)
      .select("name");
    if (!data?.length) return tgSend(chatId, "Admin hisobi topilmadi.");
    return tgSend(
      chatId,
      `✅ <b>${esc(String(data[0].name || "Admin"))}</b>, kunlik hisobot shu chatga keladi: har kuni kechqurun soat 21:00 atrofida.`,
      NO_KEYBOARD,
    );
  }

  if (cmd === "/start") {
    const linked = await customersByChat(chatId);
    if (linked.length) {
      await tgSend(chatId, `Assalomu alaykum${msg.from?.first_name ? ", " + esc(msg.from.first_name) : ""}! 👋`, NO_KEYBOARD);
      return showDebt(chatId);
    }
    return tgSend(
      chatId,
      `Assalomu alaykum! 👋\n<b>${esc(env.shopName())}</b> mijozlar botiga xush kelibsiz.\n\nBu yerda qarzingizni ko'rasiz va har bir nasiya hamda to'lov haqida xabar olasiz. Boshlash uchun do'kondagi telefon raqamingizni yuboring 👇`,
      ASK_PHONE,
    );
  }
  if (cmd === "/kabinet") return openCabinet(chatId);
  if (cmd === "/qarz") return showDebt(chatId);
  if (cmd === "/tarix") return showHistory(chatId);

  const list = await customersByChat(chatId);
  return list.length
    ? tgSend(chatId, "Hisobingiz va boshqa imkoniyatlar shaxsiy kabinetda 👇", cabinetInlineButton())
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
