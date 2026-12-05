"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertUser } from "@/lib/auth";
import { db, dbError } from "@/lib/supabase";
import { addDays, clickTotal, emptyDay, groupFlows, isYmd, ymd } from "@/lib/kassa";
import { getDailyFlows } from "@/lib/queries";
import { sendClosedReport } from "@/lib/report";

const schema = z.object({
  id: z.string().min(8).max(64),
  type: z.enum(["in", "out"]),
  amount: z.number().int().positive().max(1_000_000_000_000),
  note: z.string().trim().max(200).optional(),
  method: z.enum(["naqd", "humo", "uzcard", "click"]).default("naqd"),
  category: z.enum(["tovar", "xojalik", "oylik", "ijara", "egasi", "boshqa", "savdo"]).optional(),
  day: z.string().optional(), // o'tgan kunga yozish (YYYY-MM-DD)
});

// Xodim bugun va kechaga yoza oladi, admin istalgan kunga
function allowedDay(day: string, role: "admin" | "staff"): boolean {
  if (role === "admin") return true;
  const today = ymd();
  return day === today || day === addDays(today, -1);
}

export async function addCashEntry(input: z.input<typeof schema>): Promise<{ ok: boolean; message: string }> {
  const user = await assertUser();
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const v = p.data;
  if (v.type === "out" && (!v.category || v.category === "savdo")) return { ok: false, message: "Chiqim turini tanlang" };
  if (v.type === "out" && v.method !== "naqd" && v.method !== "click") return { ok: false, message: "Chiqim naqd yoki Click orqali bo'ladi" };
  // Kirim ikki xil: Click to'lov (savdo, darhol kiritiladi) yoki boshqa kirim (faqat naqd, masalan qaytim uchun pul)
  const isClickSale = v.type === "in" && v.category === "savdo";
  const method = v.type === "out" ? v.method : isClickSale ? "click" : "naqd";
  const category = v.type === "out" ? v.category : isClickSale ? "savdo" : null;
  const today = ymd();
  const day = v.day && isYmd(v.day) ? v.day : today;
  if (day > today) return { ok: false, message: "Kelajak sanaga yozib bo'lmaydi" };
  if (!allowedDay(day, user.role)) return { ok: false, message: "Xodim faqat bugun va kechaga yoza oladi" };
  const now = new Date().toISOString();
  // O'tgan kunga yozilsa, o'sha kunning tushlik vaqti (Toshkent) bilan
  const date = day === today ? now : new Date(`${day}T12:00:00+05:00`).toISOString();
  const { data, error } = await db()
    .from("cash_entries")
    .upsert(
      {
        id: v.id,
        type: v.type,
        amount: v.amount,
        note: v.note ?? "",
        date,
        deleted: false,
        created_by: user.login,
        created_at: now,
        method,
        category,
      },
      { onConflict: "id", ignoreDuplicates: true },
    )
    .select("id");
  if (error) return { ok: false, message: dbError(error).message };
  revalidatePath("/", "layout");
  if (!data?.length) return { ok: true, message: "Bu amal allaqachon saqlangan" };
  return { ok: true, message: isClickSale ? "Click to'lov qo'shildi" : v.type === "in" ? "Kirim qo'shildi" : "Chiqim qo'shildi" };
}

export async function deleteCashEntry(id: string): Promise<{ ok: boolean; message: string }> {
  await assertUser("admin"); // o'chirish faqat admin uchun
  const { data, error } = await db().from("cash_entries").update({ deleted: true }).eq("id", id).select("id");
  if (error) return { ok: false, message: dbError(error).message };
  if (!data?.length) return { ok: false, message: "Amal topilmadi" };
  revalidatePath("/", "layout");
  return { ok: true, message: "O'chirildi" };
}

// ---------- Kun yopish ----------
const amountField = z.number().int().min(0).max(1_000_000_000_000);
const closingSchema = z.object({
  day: z.string().refine(isYmd, "Sana noto'g'ri"),
  closing_cash: amountField,
  humo: amountField,
  uzcard: amountField,
  note: z.string().trim().max(300).optional(),
});

export async function saveClosing(input: z.input<typeof closingSchema>): Promise<{ ok: boolean; message: string }> {
  const user = await assertUser();
  const p = closingSchema.safeParse(input);
  if (!p.success) return { ok: false, message: p.error.issues[0].message };
  const v = p.data;
  if (v.day > ymd()) return { ok: false, message: "Kelajak kunni yopib bo'lmaydi" };
  if (!allowedDay(v.day, user.role)) return { ok: false, message: "Xodim faqat bugun va kechagi kunni yopa oladi" };

  const { data: existing } = await db().from("daily_closings").select("day,closed_by").eq("day", v.day).maybeSingle();
  const now = new Date().toISOString();
  // Click tizimdagi yozuvlardan olinadi (yopish paytidagi holati saqlab qo'yiladi)
  const flows = groupFlows(await getDailyFlows(v.day, v.day)).get(v.day) ?? emptyDay(v.day);
  const row: Record<string, unknown> = {
    day: v.day,
    opening_cash: 0, // har kun 0 dan boshlanadi
    closing_cash: v.closing_cash,
    humo: v.humo,
    uzcard: v.uzcard,
    click: clickTotal(flows),
    note: v.note || null,
    ...(existing ? { updated_by: user.login, updated_at: now } : { closed_by: user.login, closed_at: now }),
  };
  const { error } = await db().from("daily_closings").upsert(row, { onConflict: "day" });
  if (error) return { ok: false, message: dbError(error).message };
  revalidatePath("/", "layout");
  if (!existing) {
    // Kun birinchi marta yopildi: to'liq hisobot guruhga darhol ketadi (23:30 dan keyin yopilsa ham)
    try {
      const r = await sendClosedReport(v.day);
      if (r?.sent) return { ok: true, message: "Kun yopildi. Hisobot Telegram guruhga yuborildi" };
    } catch {
      // hisobot ketmasa ham kun yopilgan bo'lib qoladi
    }
  }
  return { ok: true, message: existing ? "Kun yakuni yangilandi" : "Kun yopildi" };
}
