import { sendDailyReport } from "@/lib/report";
import { getClosing } from "@/lib/queries";
import { ymd } from "@/lib/kassa";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Vercel Cron har kuni 16:00 UTC (21:00 Toshkent) da chaqiradi. Vercel "Authorization: Bearer <CRON_SECRET>" yuboradi.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || auth !== `Bearer ${secret}`) return new Response("forbidden", { status: 403 });
  try {
    // Kun yopilganda hisobot allaqachon yuborilgan bo'ladi: takrorlamaymiz
    if (await getClosing(ymd())) return Response.json({ ok: true, skipped: "already-closed" });
    const r = await sendDailyReport();
    return Response.json({ ok: true, ...r });
  } catch (e) {
    console.error("daily-report", e);
    return Response.json({ ok: false }, { status: 500 });
  }
}
