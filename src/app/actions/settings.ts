"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertUser, forgetUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { toE164 } from "@/lib/format";
import { hashPassword, verifyPassword } from "@/lib/password";
import { sendSms } from "@/lib/sms";
import { db, dbError } from "@/lib/supabase";
import { setupBot } from "@/lib/telegram";
import { adminLinkCode, sendDailyReport } from "@/lib/report";

type Res = { ok: boolean; message: string };

export async function installTelegramWebhook(): Promise<Res> {
  await assertUser("admin");
  if (!env.tgToken()) return { ok: false, message: "TELEGRAM_BOT_TOKEN kiritilmagan" };
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const base = env.appUrl() ?? (host ? `https://${host}` : null);
  if (!base) return { ok: false, message: "Sayt manzili aniqlanmadi" };
  const r = await setupBot(base);
  return { ok: r.ok, message: r.ok ? "Bot sozlandi: webhook, kabinet tugmasi, buyruqlar." : r.steps.filter((x) => x.startsWith("✗")).join("; ") };
}

export async function sendTestSms(phone: string): Promise<Res> {
  await assertUser("admin");
  const e164 = toE164(phone);
  if (!e164) return { ok: false, message: "Telefon raqami to'liq emas" };
  const r = await sendSms(e164, `${env.shopName()}: test xabar. SMS ishlayapti.`);
  return r.ok
    ? { ok: true, message: "Moizvonki qabul qildi. Telefon SMSni yuborishini kuting." }
    : { ok: false, message: r.error ?? "Yuborilmadi" };
}

// ---------- Foydalanuvchilar (faqat admin) ----------
const loginRe = /^[a-z0-9._-]{3,32}$/;
const pwSchema = z.string().min(6, "Parol kamida 6 belgi").max(72, "Parol juda uzun");

const newUserSchema = z.object({
  login: z.string().trim().toLowerCase().regex(loginRe, "Login: 3-32 ta lotin harfi, raqam, . _ -"),
  name: z.string().trim().min(2, "Ism kamida 2 belgi").max(60),
  password: pwSchema,
  role: z.enum(["admin", "staff"]),
});

export async function createUser(input: z.input<typeof newUserSchema>): Promise<Res> {
  await assertUser("admin");
  const p = newUserSchema.safeParse(input);
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const v = p.data;
  const { error } = await db()
    .from("app_users")
    .insert({ login: v.login, name: v.name, role: v.role, pass_hash: await hashPassword(v.password) });
  if (error) {
    if (error.code === "23505") return { ok: false, message: "Bu login band" };
    return { ok: false, message: dbError(error).message };
  }
  revalidatePath("/sozlamalar");
  return { ok: true, message: `${v.role === "admin" ? "Admin" : "Xodim"} qo'shildi: ${v.login}` };
}

async function adminCount(): Promise<number> {
  const { count } = await db().from("app_users").select("id", { count: "exact", head: true }).eq("role", "admin").eq("active", true);
  return count ?? 0;
}

async function bumpVersion(id: string) {
  const { data } = await db().from("app_users").select("session_version").eq("id", id).single();
  await db().from("app_users").update({ session_version: (data?.session_version ?? 1) + 1 }).eq("id", id);
  forgetUser(id);
}

export async function setUserActive(id: string, active: boolean): Promise<Res> {
  const me = await assertUser("admin");
  if (id === me.id && !active) return { ok: false, message: "O'zingizni o'chira olmaysiz" };
  const { data: target } = await db().from("app_users").select("role,active").eq("id", id).maybeSingle();
  if (!target) return { ok: false, message: "Foydalanuvchi topilmadi" };
  if (!active && target.role === "admin" && (await adminCount()) <= 1) return { ok: false, message: "Oxirgi adminni o'chirib bo'lmaydi" };
  const { error } = await db().from("app_users").update({ active }).eq("id", id);
  if (error) return { ok: false, message: dbError(error).message };
  await bumpVersion(id); // faol sessiyalar darhol yopiladi
  revalidatePath("/sozlamalar");
  return { ok: true, message: active ? "Faollashtirildi" : "Bloklandi. U endi kira olmaydi." };
}

export async function resetUserPassword(id: string, password: string): Promise<Res> {
  await assertUser("admin");
  const p = pwSchema.safeParse(password);
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const { data, error } = await db().from("app_users").update({ pass_hash: await hashPassword(p.data) }).eq("id", id).select("id");
  if (error) return { ok: false, message: dbError(error).message };
  if (!data?.length) return { ok: false, message: "Foydalanuvchi topilmadi" };
  await bumpVersion(id);
  revalidatePath("/sozlamalar");
  return { ok: true, message: "Parol yangilandi. Eski sessiyalar yopildi." };
}

export async function changeOwnPassword(current: string, next: string): Promise<Res> {
  const me = await assertUser("admin");
  const p = pwSchema.safeParse(next);
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const { data } = await db().from("app_users").select("pass_hash").eq("id", me.id).single();
  if (!data || !(await verifyPassword(current, data.pass_hash))) return { ok: false, message: "Joriy parol noto'g'ri" };
  const { error } = await db().from("app_users").update({ pass_hash: await hashPassword(p.data) }).eq("id", me.id);
  if (error) return { ok: false, message: dbError(error).message };
  return { ok: true, message: "Parolingiz o'zgartirildi" };
}

// ---------- Kunlik hisobot (faqat admin) ----------
export async function getReportLink(): Promise<Res & { url?: string }> {
  const me = await assertUser("admin");
  const bot = env.tgUsername()?.replace(/^@/, "");
  if (!bot || !env.tgToken()) return { ok: false, message: "Telegram bot sozlanmagan" };
  return { ok: true, message: "", url: `https://t.me/${bot}?start=${adminLinkCode(me.id)}` };
}

export async function unlinkReport(): Promise<Res> {
  const me = await assertUser("admin");
  const { error } = await db().from("app_users").update({ tg_chat_id: null, tg_linked_at: null }).eq("id", me.id);
  if (error) return { ok: false, message: dbError(error).message };
  revalidatePath("/sozlamalar");
  return { ok: true, message: "Hisobot uzildi" };
}

export async function sendReportNow(): Promise<Res> {
  await assertUser("admin");
  try {
    const r = await sendDailyReport();
    if (!r.recipients) return { ok: false, message: "Hisobot uchun Telegram ulanmagan. Avval «Telegramga ulash» ni bosing." };
    return r.failed
      ? { ok: false, message: `Yuborildi: ${r.sent}, xato: ${r.failed}${r.errors[0] ? ` (${r.errors[0]})` : ""}` }
      : { ok: true, message: `Hisobot yuborildi (${r.sent} ta chatga)` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Yuborilmadi" };
  }
}

export async function setDefaultCreditLimit(amount: number | null): Promise<Res> {
  await assertUser("admin");
  if (amount !== null && (!Number.isInteger(amount) || amount < 0 || amount > 1_000_000_000_000)) return { ok: false, message: "Limit noto'g'ri" };
  const value = amount && amount > 0 ? amount : null;
  const { error } = await db().from("app_settings").upsert({ key: "default_credit_limit", value, updated_at: new Date().toISOString() });
  if (error) return { ok: false, message: dbError(error).message };
  revalidatePath("/", "layout");
  return { ok: true, message: value ? "Umumiy limit saqlandi" : "Umumiy limit olib tashlandi" };
}
