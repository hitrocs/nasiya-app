"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertUser, isAdmin } from "@/lib/auth";
import { canStaffDelete } from "@/lib/permissions";
import { db, dbError } from "@/lib/supabase";

const schema = z.object({
  id: z.string().min(8).max(64),
  type: z.enum(["in", "out"]),
  amount: z.number().int().positive().max(1_000_000_000_000),
  note: z.string().trim().max(200).optional(),
});

export async function addCashEntry(input: z.input<typeof schema>): Promise<{ ok: boolean; message: string }> {
  const user = await assertUser();
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const v = p.data;
  const now = new Date().toISOString();
  const { data, error } = await db()
    .from("cash_entries")
    .upsert(
      { id: v.id, type: v.type, amount: v.amount, note: v.note ?? "", date: now, deleted: false, created_by: user.login, created_at: now },
      { onConflict: "id", ignoreDuplicates: true },
    )
    .select("id");
  if (error) return { ok: false, message: dbError(error).message };
  revalidatePath("/", "layout");
  if (!data?.length) return { ok: true, message: "Bu amal allaqachon saqlangan" };
  return { ok: true, message: v.type === "in" ? "Kirim qo'shildi" : "Chiqim qo'shildi" };
}

export async function deleteCashEntry(id: string): Promise<{ ok: boolean; message: string }> {
  const user = await assertUser();
  if (!isAdmin(user)) {
    const { data: row, error: rErr } = await db().from("cash_entries").select("created_by,created_at").eq("id", id).maybeSingle();
    if (rErr) return { ok: false, message: dbError(rErr).message };
    if (!row || !canStaffDelete(user.login, row)) {
      return { ok: false, message: "Xodim faqat o'zi kiritgan yozuvni 15 daqiqa ichida o'chira oladi. Adminga murojaat qiling." };
    }
  }
  const { data, error } = await db().from("cash_entries").update({ deleted: true }).eq("id", id).select("id");
  if (error) return { ok: false, message: dbError(error).message };
  if (!data?.length) return { ok: false, message: "Amal topilmadi" };
  revalidatePath("/", "layout");
  return { ok: true, message: "O'chirildi" };
}
