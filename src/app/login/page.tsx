import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { BrandMark, ZebraStripes } from "@/components/brand";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (await getCurrentUser().catch(() => null)) redirect("/");
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas p-6">
      <div className="w-full max-w-sm overflow-hidden rounded-3xl border border-line bg-white shadow-xl shadow-brand-900/5">
        <ZebraStripes className="h-3" />
        <div className="p-7">
          <div className="mb-6 flex flex-col items-center text-center">
            <BrandMark className="mb-3 size-16" />
            <h1 className="text-2xl font-extrabold tracking-tight text-brand">BESHCHINOR</h1>
            <p className="mt-1 text-sm text-ink-soft">Nasiya va kassa daftari</p>
          </div>
          <LoginForm />
        </div>
      </div>
    </div>
  );
}
