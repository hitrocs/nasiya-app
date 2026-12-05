import { fmt } from "@/lib/format";
import { SALES_SERIES, type SalesKey } from "@/lib/kassa";

// Kunlik savdo tuzilmasi: bitta gorizontal ustun (bo'laklar orasida 2px oraliq) + qiymatli legenda.
export function SalesBreakdown({ sales }: { sales: Record<SalesKey, number> }) {
  const parts = SALES_SERIES.map(([k, label, color]) => ({ k, label, color, v: Math.max(0, sales[k]) }));
  const total = parts.reduce((s, p) => s + p.v, 0);
  return (
    <div>
      {total > 0 && (
        <div className="mb-3 flex h-3 gap-[2px] overflow-hidden rounded-full" role="img" aria-label="Savdo tuzilmasi">
          {parts
            .filter((p) => p.v > 0)
            .map((p) => (
              <div key={p.k} title={`${p.label}: ${fmt(p.v)} so'm`} style={{ width: `${(p.v / total) * 100}%`, background: p.color }} />
            ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:grid-cols-3">
        {parts.map((p) => (
          <div key={p.k} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-slate-600">
              <span className="size-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
              {p.label}
            </span>
            <span className="tabular font-semibold text-slate-900">
              {fmt(p.v)}
              {total > 0 && <span className="ml-1 text-xs font-normal text-slate-400">{Math.round((p.v / total) * 100)}%</span>}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
