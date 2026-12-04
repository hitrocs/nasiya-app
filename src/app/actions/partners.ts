"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertSession } from "@/lib/auth";
import { db, dbError } from "@/lib/supabase";
import { formatPhone, isValidPhone } from "@/lib/format";

export async function createPartner(input: { name: string; phone: string }): Promise<{ ok: boolean; message: string }> {
  await assertSession();
  const p = z
    .object({
      name: z.string().trim().min(2, "Nom kamida 2 ta belgi").max(80),
      phone: z.string().refine((v) => !v.trim() || isValidPhone(v) || formatPhone(v) === "+998", "Telefon raqami to'liq emas"),
    })
    .safeParse(input);
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const { error } = await db()
    .from("partners")
    .insert({ id: crypto.randomUUID(), name: p.data.name, phone: isValidPhone(p.data.phone) ? formatPhone(p.data.phone) : "" });
  if (error) return { ok: false, message: dbError(error).message };
  revalidatePath("/", "layout");
  return { ok: true, message: "Hamkor qo'shildi" };
}

const txnSchema = z.object({
  id: z.string().min(8).max(64),
  partnerId: z.string().min(1).max(64),
  type: z.enum(["buy", "pay"]),
  amount: z.number().int().positive().max(1_000_000_000_000),
  note: z.string().trim().max(200).optional(),
});

export async function addPartnerTxn(input: z.input<typeof txnSchema>): Promise<{ ok: boolean; message: string }> {
  await assertSession();
  const p = txnSchema.safeParse(input);
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const v = p.data;
  const { data, error } = await db()
    .from("partner_txns")
    .upsert(
      { id: v.id, partner_id: v.partnerId, type: v.type, amount: v.amount, note: v.note ?? "", date: new Date().toISOString(), deleted: false },
      { onConflict: "id", ignoreDuplicates: true },
    )
    .select("id");
  if (error) return { ok: false, message: dbError(error).message };
  revalidatePath("/", "layout");
  if (!data?.length) return { ok: true, message: "Bu amal allaqachon saqlangan" };
  return { ok: true, message: v.type === "buy" ? "Nasiya qo'shildi" : "To'lov qilindi" };
}

export async function deletePartnerTxn(id: string): Promise<{ ok: boolean; message: string }> {
  await assertSession();
  const { data, error } = await db().from("partner_txns").update({ deleted: true }).eq("id", id).select("id");
  if (error) return { ok: false, message: dbError(error).message };
  if (!data?.length) return { ok: false, message: "Amal topilmadi" };
  revalidatePath("/", "layout");
  return { ok: true, message: "O'chirildi" };
}
