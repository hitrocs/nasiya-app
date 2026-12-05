import { fmt, shortSum } from "@/lib/format";

export interface DonutPart {
  key: string;
  label: string;
  color: string;
  value: number;
}

// Halqa diagramma: bo'laklar orasida 2px oraliq, markazda jami. Yonida qiymat va ulushli legenda.
export function Donut({
  parts,
  center,
  centerLabel = "jami",
  size = 148,
  empty = "Ma'lumot yo'q",
}: {
  parts: DonutPart[];
  center?: string; // markazdagi matn (bo'lmasa jami summa qisqa ko'rinishda)
  centerLabel?: string;
  size?: number;
  empty?: string;
}) {
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  const stroke = 18;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const live = parts.filter((p) => p.value > 0);
  const gap = live.length > 1 ? 2.5 : 0;
  let acc = 0;
  return (
    <div className="flex items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Savdo tuzilmasi" className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#efeae0" strokeWidth={stroke} />
          {total > 0 &&
            live.map((p) => {
              const len = (p.value / total) * c;
              const seg = (
                <circle
                  key={p.key}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={p.color}
                  strokeWidth={stroke}
                  strokeDasharray={`${Math.max(0.5, len - gap)} ${c}`}
                  strokeDashoffset={-acc}
                >
                  <title>{`${p.label}: ${fmt(p.value)} so'm`}</title>
                </circle>
              );
              acc += len;
              return seg;
            })}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="tabular text-lg font-extrabold leading-tight text-slate-900">{center ?? (total ? shortSum(total) : "0")}</div>
            <div className="text-[11px] text-slate-400">{total ? centerLabel : empty}</div>
          </div>
        </div>
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        {parts.map((p) => (
          <div key={p.key} className="text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-slate-600">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
                {p.label}
              </span>
              <span className="tabular font-bold text-slate-900">{fmt(Math.max(0, p.value))}</span>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-100">
                <div className="h-1 rounded-full" style={{ width: `${total ? (Math.max(0, p.value) / total) * 100 : 0}%`, background: p.color }} />
              </div>
              <span className="tabular w-8 text-right text-[11px] text-slate-400">{total ? Math.round((Math.max(0, p.value) / total) * 100) : 0}%</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
