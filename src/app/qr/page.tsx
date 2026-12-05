import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { BrandLogo, ZebraStripes } from "@/components/brand";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "QR plakat · BESHCHINOR" };

// Kassaga qo'yiladigan plakat: mijoz QR ni skanerlab botga ulanadi. A4 ga chop etiladi.
export default async function QrPosterPage() {
  await requireUser();
  const bot = (env.tgUsername() ?? "").replace(/^@/, "");
  const link = bot ? `https://t.me/${bot}?start=qr` : null;
  const svg = link
    ? await QRCode.toString(link, { type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: "#04503b", light: "#ffffff" } })
    : null;

  return (
    <div className="min-h-dvh bg-canvas p-4 print:bg-white print:p-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between print:hidden">
        <Link href="/" className="text-sm font-semibold text-brand">
          ← Orqaga
        </Link>
        <PrintButton />
      </div>

      <article className="mx-auto flex min-h-[270mm] max-w-[210mm] flex-col overflow-hidden rounded-3xl bg-white shadow-xl print:min-h-[285mm] print:rounded-none print:shadow-none">
        <ZebraStripes className="h-6" />
        <div className="flex flex-1 flex-col items-center px-12 py-10 text-center">
          <BrandLogo className="mb-10 h-16" />
          <h1 className="mb-3 text-5xl font-extrabold leading-tight text-brand">
            Qarzingizni
            <br />
            Telegramda kuzating
          </h1>
          <p className="mb-10 max-w-md text-xl text-ink-soft">Har bir nasiya va to'lov haqida darhol xabar oling. Bepul.</p>

          {svg ? (
            <div className="mb-10 rounded-3xl border-4 border-brand p-6">
              <div className="size-[80mm]" dangerouslySetInnerHTML={{ __html: svg }} />
            </div>
          ) : (
            <p className="mb-10 rounded-xl bg-debt-50 p-4 text-debt-700">TELEGRAM_BOT_USERNAME sozlanmagan</p>
          )}

          <ol className="grid w-full max-w-lg gap-4 text-left text-xl">
            {[
              "Telefon kamerasini QR-kodga qarating",
              "Telegramda «Start» tugmasini bosing",
              "«Raqamni yuborish» tugmasini bosing",
            ].map((t, i) => (
              <li key={t} className="flex items-center gap-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-xl font-extrabold text-white">{i + 1}</span>
                <span className="font-semibold text-slate-800">{t}</span>
              </li>
            ))}
          </ol>

          {bot && <p className="mt-auto pt-10 text-lg font-semibold text-ink-soft">yoki Telegramda qidiring: @{bot}</p>}
        </div>
        <ZebraStripes className="h-6" />
      </article>
    </div>
  );
}
