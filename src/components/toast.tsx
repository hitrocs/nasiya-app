"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, X, XCircle } from "lucide-react";

type Kind = "success" | "error" | "warning";
interface ToastItem {
  id: number;
  kind: Kind;
  message: string;
}

const Ctx = createContext<(message: string, kind?: Kind) => void>(() => {});
export const useToast = () => useContext(Ctx);

const STYLES: Record<Kind, string> = {
  success: "bg-emerald-600",
  error: "bg-rose-600",
  warning: "bg-amber-500",
};
const ICONS = { success: CheckCircle2, error: XCircle, warning: AlertTriangle };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const t = timers.current.get(id);
    if (t) clearTimeout(t);
    timers.current.delete(id);
    setItems((s) => s.filter((x) => x.id !== id));
  }, []);

  const push = useCallback(
    (message: string, kind: Kind = "success") => {
      const id = ++seq.current;
      setItems((s) => [...s.slice(-2), { id, kind, message }]);
      timers.current.set(id, setTimeout(() => dismiss(id), 3000));
    },
    [dismiss],
  );

  useEffect(() => {
    const map = timers.current;
    return () => map.forEach((t) => clearTimeout(t));
  }, []);

  return (
    <Ctx.Provider value={push}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 top-3 z-[100] flex flex-col items-center gap-2 px-3"
        role="status"
        aria-live="polite"
      >
        {items.map((t) => {
          const Icon = ICONS[t.kind];
          return (
            <div
              key={t.id}
              className={`anim-toast pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl px-4 py-3 text-white shadow-lg ${STYLES[t.kind]}`}
            >
              <Icon size={20} className="mt-0.5 shrink-0" />
              <span className="flex-1 text-sm font-medium leading-snug">{t.message}</span>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Yopish"
                className="-m-1 rounded-full p-1.5 text-white/85 hover:bg-white/15"
              >
                <X size={18} />
              </button>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}
