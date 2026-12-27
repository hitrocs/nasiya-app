import { db } from "@/lib/supabase";
import { env } from "@/lib/env";
import { fmt, fmtDate, fmtTime, phoneDigits } from "@/lib/format";
import { customersByChat, customersByPhone, getCustomerByCode } from "@/lib/queries";
import { parseCustomerStartParam } from "@/lib/customer-link";
import { cabinetInlineButton, cabinetUrl, esc, setAdminCommands, tgSend } from "@/lib/telegram";
import { parseAdminLinkCode } from "@/lib/report";
import type { CustomerRow } from "@/lib/types";
import { adminByChat, handleAdminCommand, handleAdminMessage, handleCallback, type TgCallback, type TgVoice } from "@/lib/tg-admin";

export const dynamic = "force-dynamic";

interface TgMessage {
  message_id?: number;
  chat: { id: number; type: string };
  from?: { id: number; first_name?: string };
  text?: string;
  contact?: { phone_number: string; user_id?: number };
  voice?: TgVoice;
  audio?: TgVoice;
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

// Mijozga ism ishlatilmaydi (do'kon yozgan ism noto'g'ri yoki noqulay bo'lishi mumkin): bir nechta hisob bo'lsa, ID bilan ajratiladi
function balanceLine(c: CustomerRow, many = false) {
  const b = c.balance;
  const v = b < 0 ? `Qarzingiz: <b>${fmt(-b)} so'm</b>` : b > 0 ? `Haqingiz: <b>${fmt(b)} so'm</b>` : "Qarzingiz yo'q ✅";
  return many && c.code ? `ID ${String(c.code).slice(0, 3)} ${String(c.code).slice(3)}\n${v}` : v;
}

async function needPhone(chatId: number) {
  return tgSend(chatId, "Avval do'kondagi telefon raqamingizni yuboring yoki 6 xonali mijoz ID'ingizni yozing.", ASK_PHONE);
}

async function showDebt(chatId: number) {
  const list = await customersByChat(chatId);
  if (!list.length) return needPhone(chatId);
  const total = list.reduce((s, c) => s + c.balance, 0);
  const body = list.map((c) => balanceLine(c, list.length > 1)).join("\n\n");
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
  return linkCustomers(chatId, found);
}

async function linkCustomers(chatId: number, list: CustomerRow[]) {
  await db()
    .from("customers")
    .update({ tg_chat_id: chatId, tg_linked_at: new Date().toISOString() })
    .in("id", list.map((x) => x.id));
  const body = list.map((c) => balanceLine(c, list.length > 1)).join("\n\n");
  await tgSend(chatId, `✅ <b>Ulandi!</b> Endi nasiya va to'lovlar haqida xabarlar shu yerga keladi.\n\n${body}`, NO_KEYBOARD);
  return tgSend(chatId, "Shaxsiy kabinetingiz tayyor 👇", cabinetInlineButton());
}

const MAX_FAILED_PER_DAY = 5;

// Mijoz 6 xonali ID'ni qo'lda yozdi. Suiiste'molga qarshi: kuniga 5 ta noto'g'ri urinish,
// boshqa Telegramga ulangan hisobga ID orqali ulanib bo'lmaydi.
async function linkByCode(chatId: number, code: number) {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await db()
    .from("tg_link_attempts")
    .select("id", { count: "exact", head: true })
    .eq("chat_id", chatId)
    .eq("ok", false)
    .gte("at", since);
  if ((count ?? 0) >= MAX_FAILED_PER_DAY) {
    return tgSend(chatId, "Juda ko'p noto'g'ri urinish. Ertaga qayta urinib ko'ring yoki telefon raqamingizni yuboring.", ASK_PHONE);
  }
  const c = await getCustomerByCode(code);
  const ok = !!c && (c.tg_chat_id == null || c.tg_chat_id === chatId);
  await db().from("tg_link_attempts").insert({ chat_id: chatId, ok });
  if (!c) {
    const left = MAX_FAILED_PER_DAY - (count ?? 0) - 1;
    return tgSend(chatId, `Bunday mijoz ID topilmadi. ID'ni tekshirib qayta yozing${left > 0 ? ` (yana ${left} ta urinish)` : ""}.`);
  }
  if (!ok) {
    return tgSend(chatId, "Bu hisob boshqa Telegram'ga ulangan. Do'kondan ulanish havolasini so'rang.");
  }
  return linkCustomers(chatId, [c]);
}

// Do'kon bergan imzoli havola (QR yoki SMS): to'g'ridan-to'g'ri ulaydi
async function linkByShopLink(chatId: number, code: number) {
  const c = await getCustomerByCode(code);
  if (!c) return tgSend(chatId, "Havola eskirgan: mijoz topilmadi. Do'konga murojaat qiling.");
  return linkCustomers(chatId, [c]);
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
    await setAdminCommands(chatId); // admin menyusi: /bugun, /qarz, /oxirgi, /yordam
    return tgSend(
      chatId,
      `✅ <b>${esc(String(data[0].name || "Admin"))}</b>, kunlik hisobot shu chatga keladi: kun yopilganda (yopilmasa soat 23:30 da).\n\n🎙 Endi shu yerga ovozli xabar yoki matn yuborib nasiya va to'lov yozishingiz mumkin. Masalan: «Ismoil ishchiga o'ttiz ming so'm yoz, non oldi».`,
      NO_KEYBOARD,
    );
  }

  // Admin: buyruqlar (/bugun, /qarz ...) va ovozli yoki oddiy xabar bilan nasiya/to'lov
  if (msg.voice || msg.audio || text) {
    const admin = await adminByChat(chatId);
    if (admin) {
      if (text.startsWith("/")) {
        if (await handleAdminCommand(chatId, admin, text)) return;
      } else if (await handleAdminMessage(chatId, admin, msg)) return;
    }
  }

  // Do'kon bergan havola: /start c<ID>_<imzo>
  const startArg = cmd === "/start" ? text.split(/\s+/)[1] : undefined;
  if (startArg?.startsWith("c")) {
    const code = parseCustomerStartParam(startArg);
    if (code) return linkByShopLink(chatId, code);
    return tgSend(chatId, "Havola noto'g'ri. Do'kondan yangi havola so'rang yoki telefon raqamingizni yuboring.", ASK_PHONE);
  }

  // 6 xonali mijoz ID qo'lda yozildi
  const idMatch = /^(\d{3})\s?(\d{3})$/.exec(text);
  if (idMatch) return linkByCode(chatId, Number(idMatch[1] + idMatch[2]));

  if (cmd === "/start") {
    const linked = await customersByChat(chatId);
    if (linked.length) {
      await tgSend(chatId, "Assalomu alaykum, hurmatli mijoz! 👋", NO_KEYBOARD);
      return showDebt(chatId);
    }
    return tgSend(
      chatId,
      `Assalomu alaykum! 👋\n<b>${esc(env.shopName())}</b> mijozlar botiga xush kelibsiz.\n\nBu yerda qarzingizni ko'rasiz va har bir nasiya hamda to'lov haqida xabar olasiz. Boshlash uchun do'kondagi telefon raqamingizni yuboring 👇\n\nYoki <b>6 xonali mijoz ID</b>'ingizni yozing (do'kondan so'rang).`,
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

  const update = (await req.json().catch(() => null)) as { message?: TgMessage; callback_query?: TgCallback } | null;
  if (update?.callback_query) {
    try {
      await handleCallback(update.callback_query);
    } catch (e) {
      console.error("telegram callback", e);
    }
  }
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
