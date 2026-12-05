"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CalendarDays, Loader2 } from "lucide-react";
import { Button, Field, Modal, inputCls } from "@/components/ui";
import type { RangeKey } from "@/lib/format";

export const DEFAULT_CHIPS: [RangeKey, string][] = [
  ["today", "Bugun"],
  ["yesterday", "Kecha"],
  ["week", "7 kun"],
  ["month", "Shu oy"],
  ["all", "Hammasi"],
];

// Toshkent bo'yicha bugungi sana (YYYY-MM-DD)
const todayYmd = () => new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);

export function RangeFilter({
  rangeKey,
  label,
  from,
  to,
  keep = {},
  chips = DEFAULT_CHIPS,
  defaultKey = "today",
}: {
  defaultKey?: RangeKey; // URL'da r bo'lmaganda tanlanadigan davr
  chips?: [RangeKey, string][];
  rangeKey: RangeKey;
  label: string;
  from?: string;
  to?: string;
  keep?: Record<string, string>; // davr almashganda saqlanadigan boshqa parametrlar
}) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const [target, setTarget] = useState<RangeKey | null>(null);
  const [picker, setPicker] = useState(false);
  const [f, setF] = useState(from ?? "");
  const [t, setT] = useState(to ?? "");
  const active = pending && target ? target : rangeKey;

  function go(key: RangeKey, extra: Record<string, string> = {}) {
    const q = new URLSearchParams(keep);
    if (key !== defaultKey) q.set("r", key);
    for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v);
    const s = q.toString();
    setTarget(key);
    start(() => router.push(s ? `${path}?${s}` : path, { scroll: false }));
  }

  const chip = (on: boolean) =>
    `flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition ${
      on ? "bg-brand-600 text-white shadow-sm shadow-brand-600/25" : "border border-slate-200 bg-white text-slate-600 active:bg-slate-50"
    }`;

  return (
    <div className="mb-3">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {chips.map(([k, l]) => (
          <button key={k} type="button" onClick={() => go(k)} className={chip(active === k)} aria-pressed={active === k}>
            {pending && target === k && <Loader2 size={14} className="animate-spin" />}
            {l}
          </button>
        ))}
        <button type="button" onClick={() => setPicker(true)} className={chip(active === "custom")}>
          {pending && target === "custom" ? <Loader2 size={14} className="animate-spin" /> : <CalendarDays size={15} />}
          {rangeKey === "custom" ? label : "Sana tanlash"}
        </button>
      </div>

      {picker && (
        <Modal title="Sana tanlash" onClose={() => setPicker(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!f) return;
              setPicker(false);
              go("custom", { from: f, to: t });
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <Field label="Dan">
                <input type="date" required max={todayYmd()} value={f} onChange={(e) => setF(e.target.value)} className={inputCls + " min-w-0 appearance-none"} />
              </Field>
              <Field label="Gacha (ixtiyoriy)">
                <input type="date" max={todayYmd()} min={f || undefined} value={t} onChange={(e) => setT(e.target.value)} className={inputCls + " min-w-0 appearance-none"} />
              </Field>
            </div>
            <p className="mb-4 text-xs text-slate-500">Faqat bitta kun kerak bo'lsa, «Gacha»ni bo'sh qoldiring.</p>
            <Button type="submit" className="w-full">
              Ko'rsatish
            </Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
