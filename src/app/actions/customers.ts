"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertUser, isAdmin } from "@/lib/auth";
import { db, dbError } from "@/lib/supabase";
import { formatPhone, isValidPhone, toE164 } from "@/lib/format";
import { customerBotUrl } from "@/lib/customer-link";
import { env } from "@/lib/env";
import { shopTitle } from "@/lib/messages";
import { sendSms } from "@/lib/sms";
import { getCustomer, getCustomerLite, searchCustomers } from "@/lib/queries";
import type { CustomerLite } from "@/lib/types";

export async function searchCustomersAction(q: string): Promise<CustomerLite[]> {
  await assertUser();
  return searchCustomers(String(q ?? ""));
}

export async function getCustomerLiteAction(id: string): Promise<CustomerLite | null> {
  await assertUser();
  return getCustomerLite(String(id));
}

const newCustomerSchema = z.object({
  name: z.string().trim().min(2, "Ism kamida 2 ta belgi").max(80, "Ism juda uzun"),
  phone: z.string().refine(isValidPhone, "Telefon raqami to'liq kiritilishi shart (+998 XX XXX XX XX)"),
  note: z.string().trim().max(200).optional(),
});

export type CustomerResult = { ok: true; id: string; message: string } | { ok: false; error: string };

export async function createCustomer(input: { name: string; phone: string; note?: string }): Promise<CustomerResult> {
  await assertUser();
  const p = newCustomerSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const id = crypto.randomUUID();
  const { error } = await db()
    .from("customers")
    .insert({ id, name: p.data.name, phone: formatPhone(p.data.phone), note: p.data.note ?? "", phone_updated_at: new Date().toISOString() });
  if (error) return { ok: false, error: dbError(error).message };
  revalidatePath("/", "layout");
  return { ok: true, id, message: "Mijoz qo'shildi" };
}

// Tahrirlashda eski mijozlar uchun telefon majburiy emas, lekin kiritilsa to'g'ri bo'lishi kerak.
const editSchema = z.object({
  name: z.string().trim().min(2, "Ism kamida 2 ta belgi").max(80, "Ism juda uzun"),
  phone: z.string().refine((v) => !v.trim() || isValidPhone(v) || formatPhone(v) === "+998", "Telefon raqami to'liq emas"),
  note: z.string().trim().max(200).optional(),
});

export async function updateCustomer(
  id: string,
  input: { name: string; phone: string; note?: string; creditLimit?: number | null },
): Promise<CustomerResult> {
  const user = await assertUser();
  if (!isAdmin(user)) return addMissingPhone(id, input.phone);
  const p = editSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const phone = isValidPhone(p.data.phone) ? formatPhone(p.data.phone) : "";
  const before = await getCustomer(id);
  const limit = input.creditLimit;
  const patch: Record<string, unknown> = { name: p.data.name, phone, note: p.data.note ?? "" };
  if (limit !== undefined) {
    if (limit !== null && (!Number.isInteger(limit) || limit < 0 || limit > 1_000_000_000_000)) return { ok: false, error: "Limit noto'g'ri" };
    patch.credit_limit = limit && limit > 0 ? limit : null;
  }
  if (phone && phone !== (before?.phone ?? "")) patch.phone_updated_at = new Date().toISOString();
  const { data, error } = await db()
    .from("customers")
    .update(patch)
    .eq("id", id)
    .select("id");
  if (error) return { ok: false, error: dbError(error).message };
  if (!data?.length) return { ok: false, error: "Mijoz topilmadi" };
  revalidatePath("/", "layout");
  return { ok: true, id, message: "Saqlandi" };
}

// Xodim: faqat raqami yo'q mijozga raqam qo'sha oladi (ism va izoh o'zgarmaydi).
async function addMissingPhone(id: string, phoneRaw: string): Promise<CustomerResult> {
  if (!isValidPhone(phoneRaw)) return { ok: false, error: "Telefon raqami to'liq kiritilishi shart (+998 XX XXX XX XX)" };
  const c = await getCustomer(id);
  if (!c) return { ok: false, error: "Mijoz topilmadi" };
  if (isValidPhone(c.phone)) return { ok: false, error: "Mijoz ma'lumotlarini faqat admin o'zgartira oladi." };
  const { error } = await db()
    .from("customers")
    .update({ phone: formatPhone(phoneRaw), phone_updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { ok: false, error: dbError(error).message };
  revalidatePath("/", "layout");
  return { ok: true, id, message: "Telefon raqami qo'shildi" };
}

// Mijozni o'chirish (faqat admin). Yumshoq: ro'yxat va hisoblardan chiqadi, bazada iz qoladi.
export async function deleteCustomer(id: string): Promise<CustomerResult> {
  const user = await assertUser("admin");
  const { data, error } = await db()
    .from("customers")
    .update({ deleted_at: new Date().toISOString(), deleted_by: user.login, tg_chat_id: null })
    .eq("id", String(id))
    .is("deleted_at", null)
    .select("id");
  if (error) return { ok: false, error: dbError(error).message };
  if (!data?.length) return { ok: false, error: "Mijoz topilmadi" };
  revalidatePath("/", "layout");
  return { ok: true, id, message: "Mijoz o'chirildi" };
}

// Mijoz statusini qo'lda o'rnatish (admin va xodim). null = avtomatik (to'lov intizomiga qarab).
const statusSchema = z.object({
  status: z.enum(["ishonchli", "oddiy", "nasiya_yoq", "mashennik"]).nullable(),
  note: z.string().trim().max(200).optional(),
});

export async function setCustomerStatus(id: string, input: z.input<typeof statusSchema>): Promise<CustomerResult> {
  const user = await assertUser();
  const p = statusSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const { status, note } = p.data;
  if ((status === "mashennik" || status === "nasiya_yoq") && !note) {
    return { ok: false, error: "Sababini yozing: sotuvchilar nega nasiya berilmasligini ko'radi" };
  }
  const { data, error } = await db()
    .from("customers")
    .update({
      status_override: status,
      status_note: status ? note || null : null,
      status_set_by: user.login,
      status_set_at: new Date().toISOString(),
    })
    .eq("id", String(id))
    .select("id");
  if (error) return { ok: false, error: dbError(error).message };
  if (!data?.length) return { ok: false, error: "Mijoz topilmadi" };
  revalidatePath("/", "layout");
  return { ok: true, id, message: status ? "Status o'rnatildi" : "Status avtomatikka qaytarildi" };
}

// Mijozga botga ulanish havolasini SMS orqali yuborish (admin va xodim)
export async function sendBotLinkSms(id: string): Promise<{ ok: boolean; message: string }> {
  await assertUser();
  const c = await getCustomer(String(id));
  if (!c || !c.code) return { ok: false, message: "Mijoz topilmadi" };
  const phone = toE164(c.phone);
  if (!phone) return { ok: false, message: "Mijozning telefon raqami kiritilmagan" };
  const url = customerBotUrl(c.code);
  if (!url) return { ok: false, message: "Telegram bot sozlanmagan" };
  const body = `${shopTitle(env.shopName())} do'koni: nasiyangizni Telegramda kuzating. Ulanish: ${url}`;
  const r = await sendSms(phone, body);
  try {
    await db().from("notifications").insert({
      customer_id: c.id,
      txn_id: null,
      channel: "sms",
      to_address: phone,
      body,
      status: r.ok ? "sent" : "failed",
      error: r.error ?? null,
    });
  } catch {
    // jurnal yozilmasa ham davom etamiz
  }
  return r.ok ? { ok: true, message: "Havola SMS orqali yuborildi" } : { ok: false, message: r.error ?? "SMS yuborilmadi" };
}
