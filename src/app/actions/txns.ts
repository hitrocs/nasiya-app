"use server";

import { revalidatePath } from "next/cache";
import { assertUser } from "@/lib/auth";
import { db, dbError } from "@/lib/supabase";
import { saveTxnCore, type SaveTxnResult, type TxnInput } from "@/lib/txn-core";

export type { SaveTxnResult, TxnInput } from "@/lib/txn-core";

export async function saveCustomerTxn(input: TxnInput): Promise<SaveTxnResult> {
  const user = await assertUser();
  return saveTxnCore(user, input);
}

export async function deleteCustomerTxn(txnId: string): Promise<{ ok: boolean; message: string }> {
  await assertUser("admin"); // o'chirish faqat admin uchun
  const { data, error } = await db().from("customer_txns").update({ deleted: true }).eq("id", txnId).select("id");
  if (error) return { ok: false, message: dbError(error).message };
  if (!data?.length) return { ok: false, message: "Amal topilmadi" };
  revalidatePath("/", "layout");
  return { ok: true, message: "O'chirildi" };
}
