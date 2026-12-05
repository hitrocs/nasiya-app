"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertUser } from "@/lib/auth";
import { db, dbError } from "@/lib/supabase";

type Res = { ok: boolean; message: string };
const nameSchema = z.string().trim().min(2, "Ism kamida 2 belgi").max(60, "Ism juda uzun");

// Sotuvchilarni faqat admin boshqaradi
export async function createSeller(name: string): Promise<Res> {
  await assertUser("admin");
  const p = nameSchema.safeParse(name);
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const { data: dup } = await db().from("sellers").select("id").ilike("name", p.data).eq("active", true).limit(1);
  if (dup?.length) return { ok: false, message: "Bu ismdagi sotuvchi allaqachon bor" };
  const { count } = await db().from("sellers").select("id", { count: "exact", head: true });
  const { error } = await db().from("sellers").insert({ name: p.data, sort: count ?? 0 });
  if (error) return { ok: false, message: dbError(error).message };
  revalidatePath("/", "layout");
  return { ok: true, message: `${p.data} qo'shildi` };
}

export async function renameSeller(id: string, name: string): Promise<Res> {
  await assertUser("admin");
  const p = nameSchema.safeParse(name);
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const { data, error } = await db().from("sellers").update({ name: p.data }).eq("id", String(id)).select("id");
  if (error) return { ok: false, message: dbError(error).message };
  if (!data?.length) return { ok: false, message: "Sotuvchi topilmadi" };
  revalidatePath("/", "layout");
  return { ok: true, message: "Ism o'zgartirildi" };
}

// O'chirish o'rniga yashirish: tarixdagi yozuvlar saqlanadi
export async function setSellerActive(id: string, active: boolean): Promise<Res> {
  await assertUser("admin");
  const { data, error } = await db().from("sellers").update({ active }).eq("id", String(id)).select("id");
  if (error) return { ok: false, message: dbError(error).message };
  if (!data?.length) return { ok: false, message: "Sotuvchi topilmadi" };
  revalidatePath("/", "layout");
  return { ok: true, message: active ? "Ro'yxatga qaytarildi" : "Ro'yxatdan olindi (tarixi saqlanadi)" };
}
