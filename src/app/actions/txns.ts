"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertUser } from "@/lib/auth";
import { db, dbError } from "@/lib/supabase";
import { formatPhone, isValidPhone, parseAmount } from "@/lib/format";
import { getCustomer, getDefaultCreditLimit, listSellers } from "@/lib/queries";
import { debtAgeDays, effectiveLimit, exceedsLimit } from "@/lib/debt";
import { customerStatus, debtGate, type StatusKey } from "@/lib/status";
import { notifyCustomer, outcomeText } from "@/lib/notify";
import type { NotifyOutcome } from "@/lib/types";

const schema = z
  .object({
    txnId: z.string().min(8).max(64),
    type: z.enum(["debt", "pay"]),
    amount: z.number().int().positive().max(1_000_000_000_000),
    note: z.string().trim().max(200).optional(),
    sellerId: z.string().uuid().optional(), // kim berdi (sotuvchi)
    method: z.enum(["naqd", "humo", "uzcard", "click"]).optional(), // to'lov usuli (faqat to'lovda)
    sms: z.boolean().optional(), // SMS yuborilsinmi (standart: ha). Telegram doim yuboriladi
    overpay: z.enum(["surplus", "cap"]).optional(),
    limitOk: z.boolean().optional(), // limitdan oshishini sotuvchi tasdiqladi
    statusOk: z.boolean().optional(), // mijoz statusi bo'yicha ogohlantirishni tasdiqladi
    customerId: z.string().min(1).max(64).optional(),
    newCustomer: z.object({ name: z.string().trim().min(2).max(80), phone: z.string() }).optional(),
    phone: z.string().optional(), // telefoni yo'q mavjud mijoz uchun
  })
  .refine((v) => v.customerId || v.newCustomer, "Mijoz tanlanmagan");

export type TxnInput = z.input<typeof schema>;

export type SaveTxnResult =
  | { ok: true; message: string; notify?: NotifyOutcome; customerId: string }
  | { ok: false; error: string; field?: "phone" | "name" | "amount" | "seller" | "status" }
  | { ok: false; needsOverpayChoice: true; debt: number; surplus: number; amount: number }
  | { ok: false; needsLimitConfirm: true; limit: number; currentDebt: number; debtAfter: number }
  | { ok: false; needsStatusConfirm: true; status: StatusKey; strong: boolean; ageDays: number | null; note: string | null };

export async function saveCustomerTxn(input: TxnInput): Promise<SaveTxnResult> {
  const user = await assertUser();
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const v = p.data;
  if (!parseAmount(v.amount)) return { ok: false, error: "Summa noto'g'ri", field: "amount" };

  // 0) Kim berdi: sotuvchilar ro'yxati bo'lsa, tanlash majburiy
  let seller: { id: string; name: string } | null = null;
  const sellers = await listSellers();
  if (sellers.length) {
    seller = sellers.find((s) => s.id === v.sellerId) ?? null;
    if (!seller) return { ok: false, error: "Kim tomonidan berilayotganini tanlang", field: "seller" };
  }

  // 1) Mijozni aniqlaymiz (yoki yangisini yaratamiz). Telefon raqami majburiy.
  let customerId = v.customerId;
  if (!customerId && v.newCustomer) {
    if (!isValidPhone(v.newCustomer.phone)) {
      return { ok: false, error: "Yangi mijoz uchun telefon raqami majburiy (+998 XX XXX XX XX)", field: "phone" };
    }
    customerId = crypto.randomUUID();
    const { error } = await db()
      .from("customers")
      .insert({
        id: customerId,
        name: v.newCustomer.name,
        phone: formatPhone(v.newCustomer.phone),
        note: "",
        phone_updated_at: new Date().toISOString(),
      });
    if (error) return { ok: false, error: dbError(error).message };
  }

  let customer = await getCustomer(customerId!);
  if (!customer) return { ok: false, error: "Mijoz topilmadi" };

  if (!isValidPhone(customer.phone)) {
    if (!v.phone || !isValidPhone(v.phone)) {
      return {
        ok: false,
        error: "Bu mijozning telefon raqami kiritilmagan. Nasiya yoki to'lovni saqlash uchun raqamni kiriting.",
        field: "phone",
      };
    }
    const { error } = await db()
      .from("customers")
      .update({ phone: formatPhone(v.phone), phone_updated_at: new Date().toISOString() })
      .eq("id", customer.id);
    if (error) return { ok: false, error: dbError(error).message };
    customer = { ...customer, phone: formatPhone(v.phone) };
  }

  // 2) Mijoz statusi: mashennikka nasiya berilmaydi, xavfli/kechiktiradiganlarga tasdiq bilan
  const custStatus = customerStatus(customer);
  if (v.type === "debt") {
    const gate = debtGate(custStatus, user.role);
    if (gate === "block") {
      const why = customer.status_note ? ` Sabab: ${customer.status_note}` : "";
      return {
        ok: false,
        field: "status",
        error:
          custStatus === "mashennik"
            ? `Bu mijoz «Mashennik» deb belgilangan. Nasiya berilmaydi.${why}`
            : `Bu mijozga nasiya berish to'xtatilgan. Faqat admin ruxsat bera oladi.${why}`,
      };
    }
    if (gate !== "ok" && !v.statusOk) {
      return {
        ok: false,
        needsStatusConfirm: true,
        status: custStatus,
        strong: gate === "confirm_strong",
        ageDays: debtAgeDays(customer),
        note: customer.status_note,
      };
    }
  }

  // 2a) Nasiya limiti: oshsa, sotuvchidan tasdiq so'raymiz (bloklamaymiz, lekin belgilab qo'yamiz)
  let overLimit = false;
  if (v.type === "debt") {
    const limit = effectiveLimit(customer.credit_limit, await getDefaultCreditLimit().catch(() => null));
    const chk = exceedsLimit(customer.balance, v.amount, limit);
    if (chk.exceeds && limit != null) {
      if (!v.limitOk) {
        return { ok: false, needsLimitConfirm: true, limit, currentDebt: Math.max(0, -customer.balance), debtAfter: chk.debtAfter };
      }
      overLimit = true;
    }
  }

  // 2b) To'lov qarzdan oshsa, tanlov so'raymiz
  let amount = v.amount;
  if (v.type === "pay") {
    const debt = Math.max(0, -customer.balance);
    if (amount > debt) {
      if (!v.overpay) return { ok: false, needsOverpayChoice: true, debt, surplus: amount - debt, amount };
      if (v.overpay === "cap") {
        if (debt === 0) return { ok: false, error: "Mijozning qarzi yo'q", field: "amount" };
        amount = debt;
      }
    }
  }

  // 3) Saqlash. txnId bir xil bo'lsa ikki marta yozilmaydi (qayta bosish himoyasi).
  const date = new Date().toISOString();
  const { data: ins, error: insErr } = await db()
    .from("customer_txns")
    .upsert(
      { id: v.txnId, customer_id: customer.id, type: v.type, amount, note: v.note ?? "", date, deleted: false, created_by: user.login, created_at: date, over_limit: overLimit, cust_status: custStatus, method: v.type === "pay" ? (v.method ?? null) : null, seller_id: seller?.id ?? null, seller_name: seller?.name ?? null },
      { onConflict: "id", ignoreDuplicates: true },
    )
    .select("id");
  if (insErr) return { ok: false, error: dbError(insErr).message };
  revalidatePath("/", "layout");
  const base = v.type === "debt" ? "Nasiya qo'shildi." : "To'lov qabul qilindi.";
  if (!ins?.length) return { ok: true, message: "Bu amal allaqachon saqlangan.", customerId: customer.id };

  // 4) Xabarnoma (xato bo'lsa ham amal saqlangan bo'lib qoladi)
  let outcome: NotifyOutcome | undefined;
  try {
    const fresh = await getCustomer(customer.id);
    outcome = await notifyCustomer(
      {
        customer: { id: customer.id, name: customer.name, phone: customer.phone, tg_chat_id: fresh?.tg_chat_id ?? customer.tg_chat_id, code: customer.code },
        txnId: v.txnId,
        type: v.type,
        amount,
        note: v.note,
        date,
        balanceAfter: fresh?.balance ?? customer.balance + (v.type === "debt" ? -amount : amount),
      },
      { sms: v.sms !== false },
    );
  } catch (e) {
    outcome = { channel: "none", status: "failed", detail: e instanceof Error ? e.message : "xatolik" };
  }
  return { ok: true, message: base + outcomeText(outcome), notify: outcome, customerId: customer.id };
}

export async function deleteCustomerTxn(txnId: string): Promise<{ ok: boolean; message: string }> {
  await assertUser("admin"); // o'chirish faqat admin uchun
  const { data, error } = await db().from("customer_txns").update({ deleted: true }).eq("id", txnId).select("id");
  if (error) return { ok: false, message: dbError(error).message };
  if (!data?.length) return { ok: false, message: "Amal topilmadi" };
  revalidatePath("/", "layout");
  return { ok: true, message: "O'chirildi" };
}
