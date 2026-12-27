import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/supabase";
import { configStatus } from "@/lib/env";
import { fmt } from "@/lib/format";
import { getCustomerLite, listSellers } from "@/lib/queries";
import { STATUS } from "@/lib/status";
import { esc, tgAnswer, tgDownload, tgEdit, tgSend } from "@/lib/telegram";
import { saveTxnCore } from "@/lib/txn-core";
import { recognizeAudio, recognizeText, type RecognizeResult } from "@/lib/voice/pipeline";
import type { CustomerLite } from "@/lib/types";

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
  status: "open" | "saving" | "saved" | "cancelled";
  message_id: number | null;
  created_at: string;
}

type Button = { text: string; callback_data: string };

const TTL_MS = 30 * 60_000; // kartochka 30 daqiqa amal qiladi
const MAX_SECONDS = 30;
const METHODS: [Draft["method"] & string, string][] = [
  ["naqd", "Naqd"],
  ["humo", "Humo"],
  ["uzcard", "Uzcard"],
  ["click", "Click"],
];
const EXAMPLE = "Masalan: «Ismoil ishchiga o'ttiz ming so'm yoz, non oldi» yoki «Jasur ellik ming to'ladi».";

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

function money(n: number) {
  return `${fmt(n)} so'm`;
}

function balanceText(b: number) {
  return b < 0 ? `qarzi ${money(-b)}` : b > 0 ? `haqi ${money(b)}` : "qarzi yo'q";
}

function phoneTail(p: string | null) {
  const d = (p ?? "").replace(/\D/g, "");
  return d.length >= 4 ? `…${d.slice(-4)}` : "raqamsiz";
}

/** Kartochka matni va tugmalari. */
async function renderCard(d: Draft, notice?: string, extra: Button[][] = []) {
  const sellers = await listSellers();
  const cust = d.customer_id ? await getCustomerLite(d.customer_id) : null;
  const lines: string[] = [];
  lines.push(d.type === "debt" ? "📝 <b>Nasiya</b>" : "💵 <b>To'lov</b>");
  if (cust) {
    lines.push(`Mijoz: <b>${esc(cust.name)}</b> (${phoneTail(cust.phone)})`);
    lines.push(`Hozir: ${balanceText(cust.balance)}`);
    if (cust.status && cust.status !== "oddiy" && cust.status !== "ishonchli") lines.push(`Holati: ⚠️ ${STATUS[cust.status].label}`);
  } else {
    lines.push("Mijoz: <i>qaysi biri? tanlang</i> 👇");
  }
  lines.push(`Summa: <b>${money(d.amount)}</b>`);
  if (d.note) lines.push(`Izoh: ${esc(d.note)}`);
  if (sellers.length) {
    const s = sellers.find((x) => x.id === d.seller_id);
    lines.push(`${d.type === "debt" ? "Kim berdi" : "Kim qabul qildi"}: ${s ? `<b>${esc(s.name)}</b>` : "<i>tanlang</i>"}`);
  }
  if (d.type === "pay") {
    const m = METHODS.find(([k]) => k === d.method);
    lines.push(`To'lov usuli: ${m ? `<b>${m[1]}</b>` : "<i>tanlang</i>"}`);
  }
  if (d.heard) lines.push(`\n🎙 «${esc(d.heard.slice(0, 200))}»`);
  if (notice) lines.push(`\n${notice}`);

  const rows: Button[][] = [];
  const cb = (a: string, v?: string) => `d:${d.id}:${a}${v ? ":" + v : ""}`;
  if (!cust) {
    const list: (CustomerLite | null)[] = await Promise.all(d.choices.map((id) => getCustomerLite(id)));
    list.forEach((c, i) => {
      if (c) rows.push([{ text: `${c.name} · ${phoneTail(c.phone)} · ${balanceText(c.balance)}`.slice(0, 60), callback_data: cb("c", String(i)) }]);
    });
  } else {
    if (d.choices.length > 1) rows.push([{ text: "👤 Boshqa mijoz", callback_data: cb("cc") }]);
    for (let i = 0; i < sellers.length; i += 2) {
      rows.push(sellers.slice(i, i + 2).map((s) => ({ text: `${s.id === d.seller_id ? "✅ " : ""}${s.name}`, callback_data: cb("s", s.id) })));
    }
    if (d.type === "pay") rows.push(METHODS.map(([k, t]) => ({ text: `${k === d.method ? "✅ " : ""}${t}`, callback_data: cb("m", k) })));
    rows.push([{ text: d.type === "debt" ? "🔁 To'lov deb o'zgartirish" : "🔁 Nasiya deb o'zgartirish", callback_data: cb("t") }]);
    rows.push(...extra);
    if (!extra.length) rows.push([{ text: "✅ Tasdiqlash", callback_data: cb("ok") }]);
  }
  rows.push([{ text: "❌ Bekor qilish", callback_data: cb("x") }]);
  return { text: lines.join("\n"), markup: { reply_markup: { inline_keyboard: rows } } };
}

async function summaryLine(d: Draft) {
  const cust = d.customer_id ? await getCustomerLite(d.customer_id) : null;
  return `${d.type === "debt" ? "Nasiya" : "To'lov"}: <b>${money(d.amount)}</b>${cust ? ` · ${esc(cust.name)}` : ""}${d.note ? ` · ${esc(d.note)}` : ""}`;
}

/** Adminning ovozli yoki oddiy xabari. Ishlov berilsa true. */
export async function handleAdminMessage(
  chatId: number,
  admin: TgAdmin,
  msg: { text?: string; voice?: TgVoice; audio?: TgVoice },
): Promise<boolean> {
  const voice = msg.voice ?? msg.audio;
  const text = (msg.text ?? "").trim();
  if (!voice && (!text || text.startsWith("/"))) return false;

  let waitId: number | null = null;
  const say = async (html: string, extra: Record<string, unknown> = {}) => {
    if (waitId) return tgEdit(chatId, waitId, html, extra);
    return tgSend(chatId, html, extra);
  };

  let r: RecognizeResult;
  if (voice) {
    if (!configStatus().voice) {
      await tgSend(chatId, "Ovozli kiritish hali ulanmagan (OPENAI_API_KEY yo'q). Hozircha matn bilan yozing. " + EXAMPLE);
      return true;
    }
    if ((voice.duration ?? 0) > MAX_SECONDS) {
      await tgSend(chatId, `Ovoz juda uzun. ${MAX_SECONDS} soniyadan qisqa gapiring.`);
      return true;
    }
    const w = await tgSend(chatId, "🎙 Tushunilmoqda…");
    waitId = (w.result as { message_id?: number } | undefined)?.message_id ?? null;
    const blob = await tgDownload(voice.file_id);
    if (!blob) {
      await say("Ovozni yuklab bo'lmadi. Qaytadan yuboring yoki matn bilan yozing.");
      return true;
    }
    const mt = voice.mime_type ?? "";
    const ext = mt.includes("mpeg") || mt.includes("mp3") ? "mp3" : mt.includes("mp4") || mt.includes("m4a") ? "m4a" : mt.includes("wav") ? "wav" : "ogg";
    r = await recognizeAudio(blob, ext);
  } else {
    r = await recognizeText(text);
  }

  if (!r.ok) {
    await say(`⛔ ${esc(r.error)}`);
    return true;
  }
  if (!r.amount) {
    await say(`Summa topilmadi: «${esc(r.text)}».\n${EXAMPLE}`);
    return true;
  }
  if (!r.auto && !r.choices.length) {
    await say(`Mijoz topilmadi: «${esc(r.text)}».\nIsmini aniqroq aytib qayta yuboring. ${EXAMPLE}`);
    return true;
  }

  const id = randomBytes(6).toString("hex"); // 12 belgi
  const row = {
    id,
    chat_id: chatId,
    admin_id: admin.id,
    type: r.type ?? "debt",
    customer_id: r.auto?.id ?? null,
    choices: r.auto ? [] : r.choices.map((c) => c.id),
    amount: r.amount,
    note: r.note,
    heard: r.text,
    status: "open",
  };
  const { data, error } = await db().from("tg_drafts").insert(row).select("*").single();
  if (error || !data) {
    await say("Bazaga yozib bo'lmadi. Birozdan keyin qayta urinib ko'ring.");
    return true;
  }
  const d = mapDraft(data);
  const card = await renderCard(d, r.amountGuessed ? "⚠️ «Ming» eshitilmadi, summani tekshiring." : undefined);
  const sent = await say(card.text, card.markup);
  const mid = waitId ?? (sent.result as { message_id?: number } | undefined)?.message_id ?? null;
  if (mid) await patchDraft(d.id, { message_id: mid });
  return true;
}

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
    await tgAnswer(q.id, "Ruxsat yo'q");
    return;
  }
  const d = await loadDraft(id, chatId);
  if (!d) {
    await tgAnswer(q.id, "Kartochka topilmadi");
    return;
  }
  if (d.status !== "open") {
    await tgAnswer(q.id, d.status === "saved" ? "Allaqachon yozilgan" : "Bu kartochka yopilgan");
    return;
  }
  if (Date.now() - new Date(d.created_at).getTime() > TTL_MS) {
    await patchDraft(d.id, { status: "cancelled" });
    await tgEdit(chatId, mid, `⌛ Kartochka eskirdi (30 daqiqa). Qaytadan yuboring.\n${await summaryLine(d)}`);
    await tgAnswer(q.id);
    return;
  }

  const refresh = async (notice?: string, extra: Button[][] = []) => {
    const card = await renderCard(d, notice, extra);
    await tgEdit(chatId, mid, card.text, card.markup);
  };

  switch (action) {
    case "c": {
      const cid = d.choices[Number(value)];
      if (cid) d.customer_id = cid;
      d.flags = {};
      await patchDraft(d.id, { customer_id: d.customer_id, flags: d.flags });
      await refresh();
      return void (await tgAnswer(q.id));
    }
    case "cc":
      d.customer_id = null;
      d.flags = {};
      await patchDraft(d.id, { customer_id: null, flags: d.flags });
      await refresh();
      return void (await tgAnswer(q.id));
    case "s":
      if (value && /^[0-9a-f-]{36}$/.test(value)) {
        d.seller_id = value;
        await patchDraft(d.id, { seller_id: value });
        await refresh();
      }
      return void (await tgAnswer(q.id));
    case "m":
      if (METHODS.some(([k]) => k === value)) {
        d.method = value as Draft["method"];
        await patchDraft(d.id, { method: d.method });
        await refresh();
      }
      return void (await tgAnswer(q.id));
    case "t":
      d.type = d.type === "debt" ? "pay" : "debt";
      d.method = null;
      d.flags = {};
      await patchDraft(d.id, { type: d.type, method: null, flags: d.flags });
      await refresh();
      return void (await tgAnswer(q.id));
    case "x":
      await patchDraft(d.id, { status: "cancelled" });
      await tgEdit(chatId, mid, `❌ Bekor qilindi.\n${await summaryLine(d)}`);
      return void (await tgAnswer(q.id, "Bekor qilindi"));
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
      return void (await tgAnswer(q.id));
  }

  // ---- Saqlash ----
  if (!d.customer_id) return void (await tgAnswer(q.id, "Avval mijozni tanlang"));
  const sellers = await listSellers();
  if (sellers.length && !sellers.some((s) => s.id === d.seller_id)) {
    return void (await tgAnswer(q.id, d.type === "debt" ? "Kim berganini tanlang" : "Kim qabul qilganini tanlang"));
  }
  if (d.type === "pay" && !d.method) return void (await tgAnswer(q.id, "To'lov usulini tanlang"));

  // Ikki marta bosilsa ham bitta yozuv: kartochkani band qilamiz
  const { data: locked } = await db().from("tg_drafts").update({ status: "saving", flags: d.flags }).eq("id", d.id).eq("status", "open").select("id");
  if (!locked?.length) return void (await tgAnswer(q.id, "Allaqachon yozilmoqda"));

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
      customerId: d.customer_id,
    });
  } catch (e) {
    await patchDraft(d.id, { status: "open" });
    await refresh(`⛔ ${esc(e instanceof Error ? e.message : "Xatolik")}`);
    return void (await tgAnswer(q.id));
  }

  if (res.ok) {
    await patchDraft(d.id, { status: "saved" });
    await tgEdit(chatId, mid, `✅ <b>Yozildi</b>\n${await summaryLine(d)}\n\n${esc(res.message)}`);
    return void (await tgAnswer(q.id, "Yozildi"));
  }

  await patchDraft(d.id, { status: "open" });
  const cb = (a: string) => `d:${d.id}:${a}`;
  if ("needsStatusConfirm" in res) {
    const why = res.ageDays != null ? `${res.ageDays} kundan beri to'lamagan` : STATUS[res.status].hint;
    await refresh(`⚠️ Bu mijoz «${STATUS[res.status].label}»: ${esc(why)}. Baribir yozilsinmi?`, [[{ text: "⚠️ Ha, baribir yozish", callback_data: cb("fs") }]]);
  } else if ("needsLimitConfirm" in res) {
    await refresh(`⚠️ Nasiya limiti ${money(res.limit)}. Yozilgandan keyin qarz ${money(res.debtAfter)} bo'ladi. Baribir yozilsinmi?`, [
      [{ text: "⚠️ Ha, baribir yozish", callback_data: cb("fl") }],
    ]);
  } else if ("needsOverpayChoice" in res) {
    const rows: Button[][] = [[{ text: `Haqdor qilish (+${fmt(res.surplus)})`, callback_data: cb("os") }]];
    if (res.debt > 0) rows.push([{ text: `Faqat qarzni yopish (${fmt(res.debt)})`, callback_data: cb("oc") }]);
    await refresh(`To'lov qarzdan ${money(res.surplus)} ko'p. Nima qilamiz?`, rows);
  } else {
    const hint = res.field === "phone" ? " Raqamni saytdan kiriting." : "";
    await refresh(`⛔ ${esc(res.error)}${hint}`);
  }
  await tgAnswer(q.id);
}
