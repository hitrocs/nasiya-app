"use client";

import { useEffect, type ButtonHTMLAttributes, type ReactNode, type InputHTMLAttributes } from "react";
import { Loader2, X } from "lucide-react";
import { fmt, formatPhone } from "@/lib/format";

export const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-slate-900 placeholder:text-slate-400 shadow-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 disabled:bg-slate-50 disabled:text-slate-400";

type Tone = "primary" | "danger" | "ghost" | "indigo" | "soft";
const TONES: Record<Tone, string> = {
  primary: "bg-emerald-600 text-white hover:bg-emerald-700 active:bg-emerald-800 shadow-sm shadow-emerald-600/20",
  danger: "bg-rose-600 text-white hover:bg-rose-700 active:bg-rose-800 shadow-sm shadow-rose-600/20",
  indigo: "bg-indigo-600 text-white hover:bg-indigo-700 active:bg-indigo-800 shadow-sm shadow-indigo-600/20",
  ghost: "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 active:bg-slate-100",
  soft: "bg-slate-100 text-slate-700 hover:bg-slate-200",
};

export function Button({
  tone = "primary",
  loading,
  className = "",
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; loading?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${TONES[tone]} ${className}`}
    >
      {loading && <Loader2 size={18} className="animate-spin" />}
      {children}
    </button>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <label className="mb-4 block">
      <span className="mb-1.5 block text-sm font-medium text-slate-600">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
      {error && <span className="mt-1 block text-xs font-medium text-rose-600">{error}</span>}
    </label>
  );
}

export function PhoneInput({
  value,
  onChange,
  ...rest
}: { value: string; onChange: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <input
      {...rest}
      className={inputCls}
      inputMode="tel"
      autoComplete="off"
      placeholder="+998 90 123 45 67"
      value={formatPhone(value)}
      onChange={(e) => onChange(formatPhone(e.target.value))}
    />
  );
}

export function AmountInput({
  value,
  onChange,
  ...rest
}: { value: string; onChange: (digits: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const n = parseInt(value.replace(/\D/g, ""), 10);
  return (
    <input
      {...rest}
      className={inputCls + " tabular text-lg font-semibold"}
      inputMode="numeric"
      autoComplete="off"
      placeholder="0"
      value={Number.isFinite(n) && n > 0 ? fmt(n) : ""}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 13))}
    />
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      // Faqat fonga bosilganda yopiladi (ichki bosishlar yopmaydi)
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="anim-sheet flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-md sm:rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h3 className="text-lg font-bold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Yopish" className="-m-1.5 rounded-full p-2 text-slate-400 hover:bg-slate-100">
            <X size={22} />
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-6 pt-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "O'chirish",
  busy,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="mb-5 text-slate-600">{message}</p>
      <div className="grid grid-cols-2 gap-3">
        <Button tone="ghost" onClick={onClose}>
          Bekor
        </Button>
        <Button tone="danger" loading={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[1.25rem] border border-slate-200/70 bg-white p-4 shadow-sm ${className}`}>{children}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">{children}</div>;
}
