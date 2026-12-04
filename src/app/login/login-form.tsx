"use client";

import { useActionState } from "react";
import { Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { useState } from "react";
import { login } from "@/app/actions/auth";
import { inputCls } from "@/components/ui";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, null);
  const [show, setShow] = useState(false);
  return (
    <form action={action} className="space-y-3">
      <div className="relative">
        <Lock size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          name="password"
          type={show ? "text" : "password"}
          required
          autoFocus
          autoComplete="current-password"
          placeholder="Parol"
          className={inputCls + " pl-10 pr-11"}
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? "Parolni yashirish" : "Parolni ko'rsatish"}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-2 text-slate-400"
        >
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {state?.error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{state.error}</p>}
      <button
        disabled={pending}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 font-semibold text-white shadow-sm shadow-emerald-600/20 hover:bg-emerald-700 disabled:opacity-60"
      >
        {pending && <Loader2 size={18} className="animate-spin" />} Kirish
      </button>
    </form>
  );
}
