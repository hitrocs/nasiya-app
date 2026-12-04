"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertSession } from "@/lib/auth";
import { db, dbError } from "@/lib/supabase";
import { formatPhone, isValidPhone } from "@/lib/format";
import { getCustomerLite, searchCustomers } from "@/lib/queries";
import type { CustomerLite } from "@/lib/types";

export async function searchCustomersAction(q: string): Promise<CustomerLite[]> {
  await assertSession();
  return searchCustomers(String(q ?? ""));
}

export async function getCustomerLiteAction(id: string): Promise<CustomerLite | null> {
  await assertSession();
  return getCustomerLite(String(id));
}

const newCustomerSchema = z.object({
  name: z.string().trim().min(2, "Ism kamida 2 ta belgi").max(80, "Ism juda uzun"),
  phone: z.string().refine(isValidPhone, "Telefon raqami to'liq kiritilishi shart (+998 XX XXX XX XX)"),
  note: z.string().trim().max(200).optional(),
});

export type CustomerResult = { ok: true; id: string; message: string } | { ok: false; error: string };

export async function createCustomer(input: { name: string; phone: string; note?: string }): Promise<CustomerResult> {
  await assertSession();
  const p = newCustomerSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const id = crypto.randomUUID();
  const { error } = await db()
    .from("customers")
    .insert({ id, name: p.data.name, phone: formatPhone(p.data.phone), note: p.data.note ?? "" });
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

export async function updateCustomer(id: string, input: { name: string; phone: string; note?: string }): Promise<CustomerResult> {
  await assertSession();
  const p = editSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const phone = isValidPhone(p.data.phone) ? formatPhone(p.data.phone) : "";
  const { data, error } = await db()
    .from("customers")
    .update({ name: p.data.name, phone, note: p.data.note ?? "" })
    .eq("id", id)
    .select("id");
  if (error) return { ok: false, error: dbError(error).message };
  if (!data?.length) return { ok: false, error: "Mijoz topilmadi" };
  revalidatePath("/", "layout");
  return { ok: true, id, message: "Saqlandi" };
}
