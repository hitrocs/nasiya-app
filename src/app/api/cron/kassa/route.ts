import { timingSafeEqual } from "node:crypto";
import { claimReportEvent, sendCloseReminder, sendDailyReport } from "@/lib/report";
import { getClosing } from "@/lib/queries";
import { ymd } from "@/lib/kassa";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Kechki jadval (Toshkent vaqti), Supabase pg_cron chaqiradi:
//   22:00 step=remind1  — kun yopilmagan bo'lsa guruhga eslatma
//   23:00 step=remind2  — hali ham yopilmagan bo'lsa ikkinchi eslatma
//   23:30 step=final    — hali ham yopilmagan bo'lsa hisobot savdosiz yuboriladi
// Kun yopilganda to'liq hisobot darhol ketadi (src/app/actions/cash.ts). Har bir xabar kuniga bir marta.
const STEPS = ["remind1", "remind2", "final"] as const;

function authorized(req: Request): boolean {
  const auth = req.headers.get("authorization") ?? "";
  for (const key of ["SCHEDULER_SECRET", "CRON_SECRET"]) {
    const s = process.env[key]?.trim();
    if (!s) continue;
    const a = Buffer.from(auth);
    const b = Buffer.from(`Bearer ${s}`);
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  return false;
}

async function run(req: Request) {
  if (!authorized(req)) return new Response("forbidden", { status: 403 });
  const step = new URL(req.url).searchParams.get("step") as (typeof STEPS)[number] | null;
  if (!step || !STEPS.includes(step)) return Response.json({ ok: false, error: "step" }, { status: 400 });
  const day = ymd();
  try {
    if (await getClosing(day)) return Response.json({ ok: true, skipped: "closed" });
    if (!(await claimReportEvent(day, step))) return Response.json({ ok: true, skipped: "already-sent" });
    const r = step === "final" ? await sendDailyReport(day) : await sendCloseReminder(day, step === "remind2");
    return Response.json({ ok: true, step, ...r });
  } catch (e) {
    console.error("cron/kassa", step, e);
    return Response.json({ ok: false }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
