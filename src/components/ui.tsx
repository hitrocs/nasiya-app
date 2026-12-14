"use client";

import { createPortal } from "react-dom";
import { useEffect, type ButtonHTMLAttributes, type ReactNode, type InputHTMLAttributes } from "react";
import { Loader2, X } from "lucide-react";
import { fmt, formatPhone } from "@/lib/format";

export const inputCls =
  "w-full rounded-[var(--radius-control)] border border-slate-200 bg-white px-3.5 py-3 text-slate-900 placeholder:text-slate-400 shadow-sm outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 disabled:bg-slate-50 disabled:text-slate-400";

type Tone = "primary" | "danger" | "ghost" | "indigo" | "soft";
const TONES: Record<Tone, string> = {
  primary: "bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-800 shadow-sm shadow-brand-600/20",
  danger: "bg-debt-600 text-white hover:bg-debt-700 active:bg-debt-800 shadow-sm shadow-debt-600/20",
  indigo: "bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-800 shadow-sm shadow-brand-600/20",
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
      className={`press inline-flex min-h-12 items-center justify-center gap-2 rounded-[var(--radius-control)] px-4 text-[15px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${TONES[tone]} ${className}`}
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
      {error && <span className="mt-1 block text-xs font-medium text-debt-600">{error}</span>}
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

  // Oyna doim <body> ichiga chiziladi: sahifadagi animatsiya yoki pastki menyu uni yopib qo'ymasin
  const node = (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      // Faqat fonga bosilganda yopiladi (ichki bosishlar yopmaydi)
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="anim-sheet flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[var(--radius-sheet)] bg-white shadow-2xl sm:max-w-md sm:rounded-[var(--radius-sheet)]"
      >
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-slate-200 sm:hidden" aria-hidden />
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h3 className="text-lg font-bold text-ink">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Yopish" className="press -mr-2 grid size-11 place-items-center rounded-full text-slate-400 hover:bg-slate-100">
            <X size={22} />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-5">{children}</div>
      </div>
    </div>
  );
  return typeof document === "undefined" ? node : createPortal(node, document.body);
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
  return <div className={`card p-4 ${className}`}>{children}</div>;
}

// Sahifa sarlavhasi: nom, ixtiyoriy izoh (soni, sana) va o'ngda amal
export function PageHeader({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-brand">{title}</h1>
        {sub && <div className="mt-0.5 text-sm text-ink-faint">{sub}</div>}
      </div>
      {action}
    </div>
  );
}

// Bo'lim sarlavhasi
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2.5 flex items-baseline justify-between gap-2 px-0.5">
      <h2 className="text-[17px] font-bold text-ink">{children}</h2>
      {aside && <span className="text-sm text-ink-faint">{aside}</span>}
    </div>
  );
}

// Filtr chipi (44px balandlik)
export const chipCls = (on: boolean) =>
  `press flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-semibold ${
    on ? "bg-brand-600 text-white shadow-sm shadow-brand-600/25" : "border border-line bg-white text-ink-soft hover:bg-slate-50"
  }`;

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-[var(--radius-card)] border border-dashed border-slate-300 py-10 text-center text-sm text-ink-faint">{children}</div>;
}
