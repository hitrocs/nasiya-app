import "server-only";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { configStatus, env } from "@/lib/env";
import { dayStart, fmt, fmtShortDate, fmtTime } from "@/lib/format";
import { getCustomerLite, getCustomerTxns, getLedgerStats, getRecentCustomerTxns, listCustomers, listSellers } from "@/lib/queries";
import { STATUS, type StatusKey } from "@/lib/status";
import { esc, tgAction, tgAnswer, tgCall, tgDelete, tgDownload, tgEdit, tgSend } from "@/lib/telegram";
import { saveTxnCore } from "@/lib/txn-core";
import { notifyCancel } from "@/lib/notify";
import { recognizeAudio, recognizeText, type RecognizeResult } from "@/lib/voice/pipeline";
import { decide, norm, parseUtterance, rankCustomers, stripSuffix } from "@/lib/voice/parse";
import type { CustomerLite, NotifyOutcome } from "@/lib/types";

// ---------- Telegram bot: admin ovoz yoki matn bilan nasiya/to'lov yozadi ----------
// Faqat Telegrami faol admin hisobiga ulangan chat ishlata oladi. Yozuv faqat «Tasdiqlash» bosilganda saqlanadi.

export interface TgAdmin {
  id: string;
  login: string;
  name: string;
  role: "admin";
}

export interface TgVoice {
  file_id: string;
  duration?: number;
  mime_type?: string;
  file_size?: number;
}

export interface TgCallback {
  id: string;
  from: { id: number };
  data?: string;
  message?: { message_id: number; chat: { id: number; type: string } };
}

type Awaiting = "menu" | "amount" | "customer" | "note" | null;

interface Draft {
  id: string;
  chat_id: number;
  admin_id: string;
  type: "debt" | "pay";
  customer_id: string | null;
  choices: string[];
  amount: number;
  note: string;
  heard: string;
  seller_id: string | null;
  method: "naqd" | "humo" | "uzcard" | "click" | null;
  flags: { statusOk?: boolean; limitOk?: boolean; overpay?: "surplus" | "cap" };
  status: "open" | "saving" | "saved" | "cancelled" | "undone";
  message_id: number | null;
  awaiting: Awaiting;
  saved_at: string | null;
  created_at: string;
}

type Button = { text: string; callback_data: string };

const TTL_MS = 30 * 60_000; // kartochka 30 daqiqa amal qiladi
const UNDO_MS = 5 * 60_000; // «Qaytarish» 5 daqiqa
const MAX_SECONDS = 30;
const LINE = "─────────────";
const METHODS: [NonNullable<Draft["method"]>, string, string][] = [
  ["naqd", "💵", "Naqd"],
  ["humo", "💳", "Humo"],
  ["uzcard", "💳", "Uzcard"],
  ["click", "📱", "Click"],
];
const EXAMPLES = "• «Ismoil ishchiga o'ttiz ming so'm yoz, non oldi»\n• «Jasur ellik ming to'ladi»";

const shop = () => esc(env.shopName().toUpperCase());

// ---------- Yordamchilar ----------

export async function adminByChat(chatId: number): Promise<TgAdmin | null> {
  const { data } = await db()
    .from("app_users")
    .select("id,login,name")
    .eq("tg_chat_id", chatId)
    .eq("role", "admin")
    .eq("active", true)
    .limit(1);
  const r = data?.[0];
  return r ? { id: String(r.id), login: String(r.login), name: String(r.name ?? ""), role: "admin" } : null;
}

function mapDraft(r: Record<string, unknown>): Draft {
  return {
    id: String(r.id),
    chat_id: Number(r.chat_id),
    admin_id: String(r.admin_id),
    type: r.type === "pay" ? "pay" : "debt",
    customer_id: (r.customer_id as string | null) ?? null,
    choices: Array.isArray(r.choices) ? (r.choices as string[]) : [],
    amount: Number(r.amount) || 0,
    note: String(r.note ?? ""),
    heard: String(r.heard ?? ""),
    seller_id: (r.seller_id as string | null) ?? null,
    method: (r.method as Draft["method"]) ?? null,
    flags: (r.flags as Draft["flags"]) ?? {},
    status: r.status as Draft["status"],
    message_id: r.message_id == null ? null : Number(r.message_id),
    awaiting: (r.awaiting as Awaiting) ?? null,
    saved_at: (r.saved_at as string | null) ?? null,
    created_at: String(r.created_at),
  };
}

async function loadDraft(id: string, chatId: number): Promise<Draft | null> {
  const { data } = await db().from("tg_drafts").select("*").eq("id", id).eq("chat_id", chatId).maybeSingle();
  return data ? mapDraft(data) : null;
}

async function patchDraft(id: string, patch: Partial<Draft>) {
  await db().from("tg_drafts").update(patch).eq("id", id);
}

/** Shu chatda javob kutayotgan (tahrirlanayotgan) ochiq kartochka. */
async function awaitingDraft(chatId: number): Promise<Draft | null> {
  const since = new Date(Date.now() - TTL_MS).toISOString();
  const { data } = await db()
    .from("tg_drafts")
    .select("*")
    .eq("chat_id", chatId)
    .eq("status", "open")
    .in("awaiting", ["amount", "customer", "note"])
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1);
  return data?.[0] ? mapDraft(data[0]) : null;
}

/** Shu chatda oxirgi marta tanlangan sotuvchi (faol bo'lsa). */
async function lastSeller(chatId: number): Promise<string | null> {
  const { data } = await db()
    .from("tg_drafts")
    .select("seller_id")
    .eq("chat_id", chatId)
    .eq("status", "saved")
    .not("seller_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1);
  const id = (data?.[0]?.seller_id as string | undefined) ?? null;
  if (!id) return null;
  const sellers = await listSellers();
  return sellers.some((s) => s.id === id) ? id : null;
}

const money = (n: number) => `${fmt(n)} so'm`;
const big = (n: number) => `<b><code>${fmt(n)}</code> so'm</b>`;

/** Balans: manfiy = qarz, musbat = haq. */
function bal(b: number) {
  return b < 0 ? fmt(-b) : b > 0 ? `haqi ${fmt(b)}` : "0";
}

function balNow(b: number) {
  return b < 0 ? `qarzi <b>${money(-b)}</b>` : b > 0 ? `haqi <b>${money(b)}</b>` : "qarzi yo'q ✅";
}

function phoneTail(p: string | null) {
  const d = (p ?? "").replace(/\D/g, "");
  return d.length >= 4 ? `… ${d.slice(-4, -2)} ${d.slice(-2)}` : "raqamsiz";
}

const BADGE: Partial<Record<StatusKey, string>> = {
  ishonchli: "✅ Ishonchli",
  kechiktiradi: "🟠 Kechiktiradi",
  xavfli: "🔴 Xavfli",
  nasiya_yoq: "🚫 Nasiya berilmaydi",
  mashennik: "⛔ Mashennik",
};

function badge(s?: StatusKey) {
  if (!s || s === "oddiy") return "";
  return BADGE[s] ?? STATUS[s]?.label ?? "";
}

function after(d: Pick<Draft, "type" | "amount">, balance: number) {
  return d.type === "debt" ? balance - d.amount : balance + d.amount;
}

const methodName = (k: Draft["method"]) => METHODS.find(([m]) => m === k)?.[2];

// ---------- Kartochka ----------

async function renderCard(d: Draft, notice?: string, extra: Button[][] = []) {
  const sellers = await listSellers();
  const cust = d.customer_id ? await getCustomerLite(d.customer_id) : null;
  const L: string[] = [];
  L.push(`🧾 <b>${shop()} · ${d.type === "debt" ? "NASIYA" : "TO'LOV"}</b>`);
  if (cust?.status === "mashennik" && d.type === "debt") L.push("⛔ <b>Mashennik: nasiya berilmaydi</b>");
  L.push("");
  if (cust) {
    L.push(`👤 <b>${esc(cust.name)}</b>`);
    const b = badge(cust.status);
    L.push(`     ${phoneTail(cust.phone)}${b ? ` · ${b}` : ""}`);
  } else {
    L.push("👤 <i>Qaysi mijoz? Pastdan tanlang</i> 👇");
  }
  L.push("");
  L.push(`💰 ${big(d.amount)}`);
  if (d.note) L.push(`📝 ${esc(d.note)}`);
  L.push("");
  if (cust) L.push(`📊 Qarzi: ${bal(cust.balance)} → <b>${bal(after(d, cust.balance))}</b> so'm`);
  if (sellers.length) {
    const s = sellers.find((x) => x.id === d.seller_id);
    L.push(`🧑‍💼 ${d.type === "debt" ? "Kim berdi" : "Kim oldi"}: ${s ? `<b>${esc(s.name)}</b>` : "<i>tanlang</i>"}`);
  }
  if (d.type === "pay") {
    const mn = methodName(d.method);
    L.push(`💳 To'lov usuli: ${mn ? `<b>${mn}</b>` : "<i>tanlang</i>"}`);
  }
  if (d.heard) L.push(`\n<blockquote>🎙 ${esc(d.heard.slice(0, 200))}</blockquote>`);
  if (notice) L.push(`\n${notice}`);

  const cb = (a: string, v?: string) => `d:${d.id}:${a}${v ? ":" + v : ""}`;
  const rows: Button[][] = [];

  if (d.awaiting === "menu") {
    rows.push([
      { text: "👤 Mijoz", callback_data: cb("ec") },
      { text: "💰 Summa", callback_data: cb("ea") },
      { text: "📝 Izoh", callback_data: cb("en") },
    ]);
    rows.push([{ text: d.type === "debt" ? "🔁 To'lov deb o'zgartirish" : "🔁 Nasiya deb o'zgartirish", callback_data: cb("t") }]);
    rows.push([{ text: "⬅️ Orqaga", callback_data: cb("b") }]);
  } else if (d.awaiting === "amount" || d.awaiting === "customer" || d.awaiting === "note") {
    if (d.awaiting === "note" && d.note) rows.push([{ text: "🧹 Izohsiz", callback_data: cb("nn") }]);
    rows.push([{ text: "⬅️ Orqaga", callback_data: cb("b") }]);
  } else if (!cust) {
    const list: (CustomerLite | null)[] = await Promise.all(d.choices.map((id) => getCustomerLite(id)));
    list.forEach((c, i) => {
      if (c) rows.push([{ text: `${c.name} · ${phoneTail(c.phone)} · ${bal(c.balance)}`.slice(0, 60), callback_data: cb("c", String(i)) }]);
    });
    rows.push([{ text: "✏️ Boshqa ism yozish", callback_data: cb("ec") }]);
    rows.push([{ text: "❌ Bekor qilish", callback_data: cb("x") }]);
  } else {
    if (d.choices.length > 1) rows.push([{ text: "👥 Boshqa o'xshash mijoz", callback_data: cb("cc") }]);
    for (let i = 0; i < sellers.length; i += 2) {
      rows.push(sellers.slice(i, i + 2).map((s) => ({ text: `${s.id === d.seller_id ? "✅ " : ""}${s.name}`, callback_data: cb("s", s.id) })));
    }
    if (d.type === "pay") {
      for (let i = 0; i < METHODS.length; i += 2) {
        rows.push(METHODS.slice(i, i + 2).map(([k, icon, name]) => ({ text: `${k === d.method ? "✅" : icon} ${name}`, callback_data: cb("m", k) })));
      }
    }
    rows.push(...extra);
    rows.push(
      extra.length
        ? [{ text: "✏️ Tahrirlash", callback_data: cb("e") }]
        : [
            { text: "✅ Tasdiqlash", callback_data: cb("ok") },
            { text: "✏️ Tahrirlash", callback_data: cb("e") },
          ],
    );
    rows.push([{ text: "❌ Bekor qilish", callback_data: cb("x") }]);
  }
  return { text: L.join("\n"), markup: { reply_markup: { inline_keyboard: rows } } };
}

async function refreshCard(d: Draft, notice?: string, extra: Button[][] = []) {
  if (!d.message_id) return;
  const card = await renderCard(d, notice, extra);
  await tgEdit(d.chat_id, d.message_id, card.text, card.markup);
}

async function shortLine(d: Draft) {
  const cust = d.customer_id ? await getCustomerLite(d.customer_id) : null;
  return `${d.type === "debt" ? "Nasiya" : "To'lov"} · ${money(d.amount)}${cust ? ` · ${esc(cust.name)}` : ""}`;
}

function notifyLine(o?: NotifyOutcome) {
  if (!o || o.status === "off") return "📭 Mijozga xabar yuborilmadi";
  if (o.status === "sent") return o.channel === "telegram" ? "📨 Mijozga Telegram'da xabar ketdi" : "📨 Mijozga SMS ketdi";
  return `⚠️ Mijozga xabar ketmadi: ${esc(o.detail ?? "xatolik")}`;
}

// ---------- Admin buyruqlari ----------

function welcome(admin: TgAdmin) {
  return [
    `👋 <b>Assalomu alaykum${admin.name ? `, ${esc(admin.name)}` : ""}!</b>`,
    `<b>${shop()}</b> nasiya boti.`,
    "",
    "🎙 Ovozli xabar yoki oddiy matn yuboring:",
    EXAMPLES,
    "",
    "Bot kartochka qaytaradi. <b>Tasdiqlash</b>ni bosgandagina yoziladi.",
    "",
    "📋 <b>Buyruqlar</b>",
    "/bugun : bugungi nasiya va to'lovlar",
    "/qarz Ismoil : mijoz qarzi",
    "/oxirgi : oxirgi 5 ta yozuv",
    "/yordam : yo'riqnoma",
  ].join("\n");
}

function help() {
  return [
    "📖 <b>Qanday gapirish kerak</b>",
    "",
    "Ism, summa va izohni bitta gapda ayting:",
    EXAMPLES,
    "",
    "• «Yoz», «nasiya», «qarz» desangiz nasiya bo'ladi; «to'ladi», «berdi» desangiz to'lov.",
    "• Summani so'z bilan ayting: «o'ttiz ming», «bir yarim million».",
    "• Ishchilar uchun «ishchi» so'zini qo'shing, bot ularni oldinga chiqaradi.",
    "• Ism yoki summa xato chiqsa, kartochkada <b>✏️ Tahrirlash</b>ni bosing.",
    "• Matn bilan yozsangiz, ovoz xizmatiga pul ketmaydi.",
    "• Yozilgandan keyin 5 daqiqa ichida <b>↩️ Qaytarish</b> mumkin.",
  ].join("\n");
}

async function today() {
  const from = dayStart(new Date());
  const to = new Date(from.getTime() + 24 * 3600_000);
  const s = await getLedgerStats(from, to);
  return [
    `📅 <b>Bugun · ${fmtShortDate(new Date())}</b>`,
    LINE,
    `📝 Nasiya: <b>${s.debtCnt} ta</b> · ${big(s.debtSum)}`,
    `💵 To'lov: <b>${s.payCnt} ta</b> · ${big(s.paySum)}`,
  ].join("\n");
}

function txnLine(t: { type: "debt" | "pay"; amount: number; date: string; note: string | null; seller_name?: string | null }, name?: string) {
  const icon = t.type === "debt" ? "📝" : "💵";
  const parts = [`${fmtShortDate(t.date)} ${fmtTime(t.date)}`, `${icon} ${money(t.amount)}`];
  if (name) parts.push(esc(name));
  if (t.note) parts.push(esc(t.note.slice(0, 30)));
  if (t.seller_name) parts.push(esc(t.seller_name));
  return `• ${parts.join(" · ")}`;
}

async function lookup(arg: string) {
  const tokens = norm(arg).split(" ").filter(Boolean).map(stripSuffix);
  if (!tokens.length) return "Ismni yozing: <code>/qarz Ismoil</code>";
  const customers = await listCustomers();
  const ranked = rankCustomers(tokens, tokens.some((t) => t.startsWith("ishchi")), customers)
    .filter((r) => r.score >= 0.8)
    .slice(0, 3);
  if (!ranked.length) return `🔍 «${esc(arg)}» topilmadi. Ismni boshqacha yozib ko'ring.`;
  const L: string[] = [];
  for (const [i, r] of ranked.entries()) {
    const c = r.item;
    L.push(`👤 <b>${esc(c.name)}</b> · ${phoneTail(c.phone)}`);
    L.push(c.balance < 0 ? `💰 Qarzi: ${big(-c.balance)}` : c.balance > 0 ? `💰 Haqi: ${big(c.balance)}` : "💰 Qarzi yo'q ✅");
    if (i === 0) {
      const txns = (await getCustomerTxns(c.id)).filter((t) => !t.deleted).slice(0, 3);
      if (txns.length) L.push(...txns.map((t) => txnLine(t)));
    }
    L.push("");
  }
  return L.join("\n").trim();
}

async function recent() {
  const now = new Date();
  const list = await getRecentCustomerTxns(dayStart(now, -30), new Date(now.getTime() + 60_000), 5);
  if (!list.length) return "Oxirgi 30 kunda yozuv yo'q.";
  return [`🕘 <b>Oxirgi ${list.length} ta yozuv</b>`, LINE, ...list.map((t) => txnLine(t, t.customerName))].join("\n");
}

/** Admin buyrug'i (/start, /bugun, /qarz, /oxirgi, /yordam). Ishlov berilsa true. */
export async function handleAdminCommand(chatId: number, admin: TgAdmin, text: string): Promise<boolean> {
  const [rawCmd, ...rest] = text.trim().split(/\s+/);
  const cmd = rawCmd.split("@")[0].toLowerCase();
  const arg = rest.join(" ");
  let reply: string | null = null;
  if (cmd === "/start" && !arg) reply = welcome(admin);
  else if (cmd === "/yordam" || cmd === "/help") reply = help();
  else if (cmd === "/bugun" || cmd === "/qarz" || cmd === "/oxirgi") {
    await tgAction(chatId);
    reply = cmd === "/bugun" ? await today() : cmd === "/qarz" ? await lookup(arg) : await recent();
  }
  if (reply == null) return false;
  await tgSend(chatId, reply);
  return true;
}

// ---------- Ovoz yoki matn ----------

/** Adminning ovozli yoki oddiy xabari. Ishlov berilsa true. */
export async function handleAdminMessage(
  chatId: number,
  admin: TgAdmin,
  msg: { message_id?: number; text?: string; voice?: TgVoice; audio?: TgVoice },
): Promise<boolean> {
  const voice = msg.voice ?? msg.audio;
  const text = (msg.text ?? "").trim();
  if (!voice && (!text || text.startsWith("/"))) return false;

  // Kartochka tahrirlanayotgan bo'lsa, matn o'sha kartochkaga ketadi
  if (!voice) {
    const d = await awaitingDraft(chatId);
    if (d) {
      await applyEdit(d, text);
      if (msg.message_id) await tgDelete(chatId, msg.message_id);
      return true;
    }
  }

  let waitId: number | null = null;
  const say = async (html: string, extra: Record<string, unknown> = {}) => {
    if (waitId) return tgEdit(chatId, waitId, html, extra);
    return tgSend(chatId, html, extra);
  };

  let r: RecognizeResult;
  if (voice) {
    if (!configStatus().voice) {
      await tgSend(chatId, `📵 Ovoz xizmati hali ulanmagan. Hozircha matn bilan yozing:\n${EXAMPLES}`);
      return true;
    }
    if ((voice.duration ?? 0) > MAX_SECONDS) {
      await tgSend(chatId, `⏱ Ovoz juda uzun. ${MAX_SECONDS} soniyadan qisqa gapiring.`);
      return true;
    }
    await tgAction(chatId);
    const w = await tgSend(chatId, "🎙 <i>Eshitilyapti…</i>");
    waitId = (w.result as { message_id?: number } | undefined)?.message_id ?? null;
    const blob = await tgDownload(voice.file_id);
    if (!blob) {
      await say("😕 Ovozni yuklab bo'lmadi. Qaytadan yuboring yoki matn bilan yozing.");
      return true;
    }
    const mt = voice.mime_type ?? "";
    const ext = mt.includes("mpeg") || mt.includes("mp3") ? "mp3" : mt.includes("mp4") || mt.includes("m4a") ? "m4a" : mt.includes("wav") ? "wav" : "ogg";
    r = await recognizeAudio(blob, ext, () => say("🔍 <i>Mijoz qidirilmoqda…</i>"));
  } else {
    await tgAction(chatId);
    r = await recognizeText(text);
  }

  if (!r.ok) {
    await say(`📵 ${esc(r.error)}\nMatn bilan yozib yuborsangiz ham bo'ladi.`);
    return true;
  }
  if (!r.amount) {
    await say(`😕 Summani tushunmadim.\n<blockquote>🎙 ${esc(r.text)}</blockquote>\n«O'ttiz ming» kabi aniq ayting. Masalan:\n${EXAMPLES}`);
    return true;
  }
  if (!r.auto && !r.choices.length) {
    await say(`🔍 Mijoz topilmadi.\n<blockquote>🎙 ${esc(r.text)}</blockquote>\nIsmini aniqroq aytib qayta yuboring yoki <code>/qarz ism</code> bilan qidiring.`);
    return true;
  }

  const row = {
    id: randomBytes(6).toString("hex"), // 12 belgi
    chat_id: chatId,
    admin_id: admin.id,
    type: r.type ?? "debt",
    customer_id: r.auto?.id ?? null,
    choices: r.auto ? [] : r.choices.map((c) => c.id),
    amount: r.amount,
    note: r.note,
    heard: r.text,
    seller_id: await lastSeller(chatId),
    status: "open",
  };
  const { data, error } = await db().from("tg_drafts").insert(row).select("*").single();
  if (error || !data) {
    await say("😕 Bazaga yozib bo'lmadi. Birozdan keyin qayta urinib ko'ring.");
    return true;
  }
  const d = mapDraft(data);
  const card = await renderCard(d, r.amountGuessed ? "⚠️ «Ming» eshitilmadi, summani tekshiring." : undefined);
  const sent = await say(card.text, card.markup);
  const mid = waitId ?? (sent.result as { message_id?: number } | undefined)?.message_id ?? null;
  if (mid) await patchDraft(d.id, { message_id: mid });
  return true;
}

/** Tahrirlash: admin yozgan matnni kartochkaga qo'llaydi. */
async function applyEdit(d: Draft, text: string) {
  if (d.awaiting === "amount") {
    const digits = text.replace(/[\s.,]/g, "");
    let amount = /^\d+$/.test(digits) ? Number(digits) : parseUtterance(text).amount;
    if (amount > 0 && amount < 1000 && /^\d+$/.test(digits)) amount *= 1000; // "20" = 20 ming
    if (!amount) return refreshCard(d, "😕 Summani tushunmadim. «20 ming» yoki «20000» deb yozing.");
    Object.assign(d, { amount, awaiting: null, flags: {} });
    await patchDraft(d.id, { amount, awaiting: null, flags: {} });
    return refreshCard(d, "✏️ Summa o'zgardi.");
  }
  if (d.awaiting === "note") {
    Object.assign(d, { note: text.slice(0, 200), awaiting: null });
    await patchDraft(d.id, { note: d.note, awaiting: null });
    return refreshCard(d, "✏️ Izoh o'zgardi.");
  }
  if (d.awaiting === "customer") {
    const tokens = norm(text).split(" ").filter(Boolean).map(stripSuffix);
    const customers = await listCustomers();
    const { auto, choices } = decide(rankCustomers(tokens, tokens.some((t) => t.startsWith("ishchi")), customers));
    if (!auto && !choices.length) return refreshCard(d, `🔍 «${esc(text)}» topilmadi. Boshqacha yozib ko'ring.`);
    const patch = { customer_id: auto?.id ?? null, choices: auto ? [] : choices.map((c) => c.id), awaiting: null, flags: {} };
    Object.assign(d, patch);
    await patchDraft(d.id, patch);
    return refreshCard(d, auto ? "✏️ Mijoz o'zgardi." : undefined);
  }
}

// ---------- Tugmalar ----------

/** Kartochkadagi tugma bosildi. */
export async function handleCallback(q: TgCallback): Promise<void> {
  const m = /^d:([0-9a-f]{12}):([a-z]{1,2})(?::(.+))?$/.exec(q.data ?? "");
  const chatId = q.message?.chat.id;
  const mid = q.message?.message_id;
  if (!m || !chatId || !mid || chatId !== q.from.id) {
    await tgAnswer(q.id);
    return;
  }
  const [, id, action, value] = m;
  const admin = await adminByChat(chatId);
  if (!admin) {
    await tgAnswer(q.id, "Ruxsat yo'q", true);
    return;
  }
  const d = await loadDraft(id, chatId);
  if (!d) {
    await tgAnswer(q.id, "Kartochka topilmadi");
    return;
  }
  d.message_id = mid;

  if (action === "u") return undo(q, d, admin);

  if (d.status !== "open") {
    await tgAnswer(q.id, d.status === "saved" ? "Allaqachon yozilgan" : "Bu kartochka yopilgan");
    return;
  }
  if (Date.now() - new Date(d.created_at).getTime() > TTL_MS) {
    await patchDraft(d.id, { status: "cancelled", awaiting: null });
    await tgEdit(chatId, mid, `⌛ <b>Muddati o'tdi</b> (30 daqiqa)\n${await shortLine(d)}\nQaytadan yuboring.`);
    await tgAnswer(q.id);
    return;
  }

  const set = async (patch: Partial<Draft>, notice?: string) => {
    Object.assign(d, patch);
    await patchDraft(d.id, patch);
    await refreshCard(d, notice);
    await tgAnswer(q.id);
  };

  switch (action) {
    case "c":
      return set({ customer_id: d.choices[Number(value)] ?? d.customer_id, flags: {} });
    case "cc":
      return set({ customer_id: null, flags: {} });
    case "s":
      if (value && /^[0-9a-f-]{36}$/.test(value)) return set({ seller_id: value });
      await tgAnswer(q.id);
      return;
    case "m":
      if (METHODS.some(([k]) => k === value)) return set({ method: value as Draft["method"] });
      await tgAnswer(q.id);
      return;
    case "t":
      return set({ type: d.type === "debt" ? "pay" : "debt", method: null, flags: {}, awaiting: null });
    case "e":
      return set({ awaiting: "menu" });
    case "b":
      return set({ awaiting: null });
    case "ea":
      return set({ awaiting: "amount" }, "✏️ <b>Yangi summani yozib yuboring</b> (masalan: 20 ming)");
    case "ec":
      return set({ awaiting: "customer" }, "✏️ <b>Mijoz ismini yozib yuboring</b>");
    case "en":
      return set({ awaiting: "note" }, "✏️ <b>Yangi izohni yozib yuboring</b>");
    case "nn":
      return set({ note: "", awaiting: null }, "✏️ Izoh olib tashlandi.");
    case "x":
      await patchDraft(d.id, { status: "cancelled", awaiting: null });
      await tgEdit(chatId, mid, `❌ <b>Bekor qilindi</b>\n${await shortLine(d)}`);
      await tgAnswer(q.id, "Bekor qilindi");
      return;
    case "fs":
      d.flags = { ...d.flags, statusOk: true };
      break;
    case "fl":
      d.flags = { ...d.flags, limitOk: true };
      break;
    case "os":
      d.flags = { ...d.flags, overpay: "surplus" };
      break;
    case "oc":
      d.flags = { ...d.flags, overpay: "cap" };
      break;
    case "ok":
      break;
    default:
      await tgAnswer(q.id);
      return;
  }
  return save(q, d, admin);
}

async function save(q: TgCallback, d: Draft, admin: TgAdmin): Promise<void> {
  const chatId = d.chat_id;
  const mid = d.message_id!;
  if (!d.customer_id) {
    await tgAnswer(q.id, "Avval mijozni tanlang", true);
    return;
  }
  const customerId = d.customer_id;
  const sellers = await listSellers();
  if (sellers.length && !sellers.some((s) => s.id === d.seller_id)) {
    await tgAnswer(q.id, d.type === "debt" ? "Kim berganini tanlang" : "Kim olganini tanlang", true);
    return;
  }
  if (d.type === "pay" && !d.method) {
    await tgAnswer(q.id, "To'lov usulini tanlang", true);
    return;
  }

  // Ikki marta bosilsa ham bitta yozuv: kartochkani band qilamiz
  const { data: locked } = await db()
    .from("tg_drafts")
    .update({ status: "saving", flags: d.flags, awaiting: null })
    .eq("id", d.id)
    .eq("status", "open")
    .select("id");
  if (!locked?.length) {
    await tgAnswer(q.id, "Allaqachon yozilmoqda");
    return;
  }
  await tgAnswer(q.id, "Yozilmoqda…");

  let res;
  try {
    res = await saveTxnCore(admin, {
      txnId: `tg_${d.id}`,
      type: d.type,
      amount: d.amount,
      note: d.note,
      sms: true,
      sellerId: d.seller_id ?? undefined,
      method: d.type === "pay" ? (d.method ?? undefined) : undefined,
      overpay: d.flags.overpay,
      limitOk: d.flags.limitOk,
      statusOk: d.flags.statusOk,
      customerId,
    });
  } catch (e) {
    await patchDraft(d.id, { status: "open" });
    return refreshCard(d, `📵 ${esc(e instanceof Error ? e.message : "Xatolik")}. Qayta bosib ko'ring.`);
  }

  if (res.ok) {
    const savedAt = new Date().toISOString();
    await patchDraft(d.id, { status: "saved", saved_at: savedAt });
    const cust = await getCustomerLite(customerId);
    const seller = sellers.find((s) => s.id === d.seller_id);
    const mn = d.type === "pay" ? methodName(d.method) : undefined;
    const L = [
      `✅ <b>YOZILDI · ${d.type === "debt" ? "NASIYA" : "TO'LOV"}</b>`,
      "",
      `👤 <b>${esc(cust?.name ?? "")}</b>`,
      `💰 ${big(d.amount)}${d.note ? ` · ${esc(d.note)}` : ""}`,
      cust ? `📊 Hozir: ${balNow(cust.balance)}` : "",
      `🧑‍💼 ${esc(seller?.name ?? admin.name)}${mn ? ` · ${mn}` : ""} · ${fmtTime(savedAt)}`,
      notifyLine(res.notify),
    ].filter(Boolean);
    await tgEdit(chatId, mid, L.join("\n"), {
      reply_markup: { inline_keyboard: [[{ text: "↩️ Qaytarish (5 daqiqa)", callback_data: `d:${d.id}:u` }]] },
    });
    return;
  }

  await patchDraft(d.id, { status: "open" });
  const cb = (a: string) => `d:${d.id}:${a}`;
  if ("needsStatusConfirm" in res) {
    const why = res.ageDays != null ? `${res.ageDays} kundan beri to'lamagan` : STATUS[res.status].hint;
    return refreshCard(d, `⚠️ <b>Diqqat:</b> bu mijoz «${STATUS[res.status].label}», ${esc(why)}. Baribir yozilsinmi?`, [
      [{ text: "⚠️ Ha, baribir yozish", callback_data: cb("fs") }],
    ]);
  }
  if ("needsLimitConfirm" in res) {
    return refreshCard(d, `⚠️ <b>Limit oshyapti:</b> limit ${money(res.limit)}, yozilgandan keyin qarz ${money(res.debtAfter)} bo'ladi. Baribir yozilsinmi?`, [
      [{ text: "⚠️ Ha, baribir yozish", callback_data: cb("fl") }],
    ]);
  }
  if ("needsOverpayChoice" in res) {
    const rows: Button[][] = [[{ text: `➕ Haqdor qilish (+${fmt(res.surplus)})`, callback_data: cb("os") }]];
    if (res.debt > 0) rows.push([{ text: `🧾 Faqat qarzni yopish (${fmt(res.debt)})`, callback_data: cb("oc") }]);
    return refreshCard(d, `💡 To'lov qarzdan ${money(res.surplus)} ko'p. Nima qilamiz?`, rows);
  }
  const hint = res.field === "phone" ? "\nRaqamni saytdagi mijoz kartasidan kiriting." : "";
  return refreshCard(d, `⛔ ${esc(res.error)}${hint}`);
}

/** «Qaytarish»: 5 daqiqa ichida yozuvni bekor qiladi va mijozga xabar beradi. */
async function undo(q: TgCallback, d: Draft, admin: TgAdmin): Promise<void> {
  const chatId = d.chat_id;
  const mid = d.message_id!;
  if (d.status !== "saved" || !d.saved_at) {
    await tgAnswer(q.id, "Qaytarib bo'lmaydi");
    return;
  }
  if (Date.now() - new Date(d.saved_at).getTime() > UNDO_MS) {
    await tgCall("editMessageReplyMarkup", { chat_id: chatId, message_id: mid, reply_markup: { inline_keyboard: [] } });
    await tgAnswer(q.id, "5 daqiqa o'tdi. Endi saytdan o'chiring.", true);
    return;
  }
  const { data: locked } = await db().from("tg_drafts").update({ status: "undone" }).eq("id", d.id).eq("status", "saved").select("id");
  if (!locked?.length) {
    await tgAnswer(q.id, "Allaqachon qaytarilgan");
    return;
  }

  const txnId = `tg_${d.id}`;
  const { data: txn } = await db().from("customer_txns").update({ deleted: true }).eq("id", txnId).select("date").maybeSingle();
  if (!txn) {
    await patchDraft(d.id, { status: "saved" });
    await tgAnswer(q.id, "Yozuv topilmadi", true);
    return;
  }
  revalidatePath("/", "layout");
  const cust = d.customer_id ? await getCustomerLite(d.customer_id) : null;
  let outcome: NotifyOutcome | undefined;
  if (cust) {
    const { data: full } = await db().from("customers").select("id,name,phone,tg_chat_id").eq("id", cust.id).maybeSingle();
    if (full) {
      outcome = await notifyCancel(
        {
          id: String(full.id),
          name: String(full.name),
          phone: (full.phone as string | null) ?? null,
          tg_chat_id: full.tg_chat_id == null ? null : Number(full.tg_chat_id),
        },
        { txnId, type: d.type, amount: d.amount, date: String(txn.date), balanceAfter: cust.balance },
      ).catch(() => undefined);
    }
  }
  const L = [
    "↩️ <b>QAYTARILDI</b>",
    await shortLine(d),
    cust ? `📊 Hozir: ${balNow(cust.balance)}` : "",
    outcome?.status === "sent" ? "📨 Mijozga «bekor qilindi» xabari ketdi" : outcome ? `⚠️ Mijozga xabar ketmadi: ${esc(outcome.detail ?? "xatolik")}` : "",
    `👤 ${esc(admin.name || admin.login)} · ${fmtTime(new Date())}`,
  ].filter(Boolean);
  await tgEdit(chatId, mid, L.join("\n"));
  await tgAnswer(q.id, "Qaytarildi");
}
