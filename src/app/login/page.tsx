import { redirect } from "next/navigation";
import { hasSession } from "@/lib/auth";
import { env } from "@/lib/env";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (await hasSession()) redirect("/");
  const shop = env.shopName();
  return (
    <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-emerald-50 to-slate-100 p-6">
      <div className="w-full max-w-sm rounded-3xl border border-slate-200/70 bg-white p-7 shadow-xl shadow-slate-900/5">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-emerald-600 text-2xl font-bold text-white">
            {shop.slice(0, 1)}
          </div>
          <h1 className="text-xl font-bold">{shop}</h1>
          <p className="mt-1 text-sm text-slate-500">Kirish uchun parolni kiriting</p>
        </div>
        <LoginForm />
      </div>
    </div>
  );
}
