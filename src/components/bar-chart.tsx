"use client";

import { useEffect, useRef, useState } from "react";
import { fmt } from "@/lib/format";

export interface Series {
  key: string;
  label: string;
  color: string;
}

// Qisqa summa: 1 250 000 -> "1,3 mln", 800 000 -> "800 ming"
export function shortSum(n: number): string {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${(n / 1_000_000).toFixed(a >= 10_000_000 ? 0 : 1).replace(".", ",")} mln`;
  if (a >= 1_000) return `${Math.round(n / 1_000)} ming`;
  return String(n);
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

// Yuqori burchaklari yumaloq ustun (asosga yopishgan)
function barPath(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return "";
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

/**
 * Kunlik ustunli grafik. mode="stack": bo'laklar ustma-ust (2px oraliq), "group": yonma-yon.
 * values[i] === null -> shu kun ma'lumoti yo'q (masalan, kun yopilmagan).
 */
export function BarChart({
  labels,
  series,
  values,
  mode = "stack",
  height = 200,
  emptyHint = "Ma'lumot yo'q",
}: {
  labels: string[]; // har kun uchun yorliq, masalan "05.12"
  series: Series[];
  values: (Record<string, number> | null)[];
  mode?: "stack" | "group";
  height?: number;
  emptyHint?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = labels.length;
  const padL = 52;
  const padB = 22;
  const padT = 8;
  const plotW = Math.max(0, width - padL - 4);
  const plotH = height - padB - padT;

  const totals = values.map((v) => (v ? series.reduce((s, x) => s + Math.max(0, v[x.key] ?? 0), 0) : 0));
  const peak = mode === "stack" ? Math.max(0, ...totals) : Math.max(0, ...values.flatMap((v) => (v ? series.map((s) => v[s.key] ?? 0) : [0])));
  const max = niceMax(peak);
  const y = (v: number) => padT + plotH - (v / max) * plotH;
  const slot = n ? plotW / n : 0;
  const barW = Math.max(2, Math.min(28, slot * (mode === "group" ? 0.8 : 0.66)));
  const ticks = [0, max / 2, max];
  const labelEvery = Math.max(1, Math.ceil(n / 6));
  const hasData = totals.some((t) => t > 0);

  function pick(clientX: number) {
    const el = ref.current;
    if (!el || !n) return;
    const x = clientX - el.getBoundingClientRect().left - padL;
    setHover(Math.min(n - 1, Math.max(0, Math.floor(x / slot))));
  }

  const h = hover != null ? values[hover] : null;
  const tipLeft = hover != null ? Math.min(Math.max(padL + slot * hover + slot / 2 - 80, 0), Math.max(0, width - 160)) : 0;

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
        {series.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      <div
        ref={ref}
        className="relative select-none"
        style={{ height }}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
      >
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label="Kunlik grafik">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={width - 4} y1={y(t)} y2={y(t)} stroke="#e5dfd2" strokeDasharray={t === 0 ? undefined : "3 3"} />
                <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="#6b7068">
                  {t === 0 ? "0" : shortSum(t)}
                </text>
              </g>
            ))}
            {values.map((v, i) => {
              const cx = padL + slot * i + slot / 2;
              const dim = hover != null && hover !== i ? 0.45 : 1;
              if (!v) {
                return <circle key={i} cx={cx} cy={y(0) - 3} r={1.5} fill="#cfc8b8" />;
              }
              if (mode === "group") {
                const w = barW / series.length - 1;
                return (
                  <g key={i} opacity={dim}>
                    {series.map((s, j) => {
                      const val = Math.max(0, v[s.key] ?? 0);
                      return <path key={s.key} d={barPath(cx - barW / 2 + j * (w + 2), y(val), w, y(0) - y(val), 3)} fill={s.color} />;
                    })}
                  </g>
                );
              }
              let acc = 0;
              const parts = series.map((s) => ({ s, val: Math.max(0, v[s.key] ?? 0) })).filter((p) => p.val > 0);
              return (
                <g key={i} opacity={dim}>
                  {parts.map((p, j) => {
                    const top = y(acc + p.val);
                    const bottom = y(acc);
                    acc += p.val;
                    const gap = j > 0 ? 2 : 0; // 2px oraliq bo'laklar orasida
                    const hgt = Math.max(0, bottom - top - gap);
                    const isTop = j === parts.length - 1;
                    return isTop ? (
                      <path key={p.s.key} d={barPath(cx - barW / 2, top, barW, hgt, 4)} fill={p.s.color} />
                    ) : (
                      <rect key={p.s.key} x={cx - barW / 2} y={top} width={barW} height={hgt} fill={p.s.color} />
                    );
                  })}
                </g>
              );
            })}
            {labels.map((l, i) => {
              const last = i === n - 1;
              // oxirgi yorliq chetdan chiqmasin; oldingisiga juda yaqin bo'lsa ko'rsatilmaydi
              if (!(i % labelEvery === 0 || (last && (n - 1) % labelEvery >= labelEvery / 2))) return null;
              return (
                <text
                  key={i}
                  x={last ? width - 4 : padL + slot * i + slot / 2}
                  y={height - 6}
                  textAnchor={last ? "end" : "middle"}
                  fontSize="10"
                  fill="#6b7068"
                >
                  {l}
                </text>
              );
            })}
          </svg>
        )}
        {!hasData && width > 0 && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center pl-12 text-sm text-slate-400">{emptyHint}</div>
        )}
        {hover != null && (
          <div
            className="pointer-events-none absolute top-0 z-10 w-40 rounded-xl border border-slate-200 bg-white p-2.5 text-xs shadow-lg"
            style={{ left: tipLeft }}
          >
            <div className="mb-1 font-semibold text-slate-500">{labels[hover]}</div>
            {h ? (
              <>
                {series.map((s) => (
                  <div key={s.key} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-slate-500">
                      <span className="h-0.5 w-3 rounded" style={{ background: s.color }} />
                      {s.label}
                    </span>
                    <b className="tabular text-slate-900">{fmt(h[s.key] ?? 0)}</b>
                  </div>
                ))}
                {mode === "stack" && (
                  <div className="mt-1 flex justify-between border-t border-slate-100 pt-1">
                    <span className="text-slate-500">Jami</span>
                    <b className="tabular">{fmt(totals[hover])}</b>
                  </div>
                )}
              </>
            ) : (
              <div className="text-slate-500">{emptyHint}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
