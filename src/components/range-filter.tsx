import Link from "next/link";
import { CalendarDays } from "lucide-react";
import type { DateRange } from "@/lib/format";

const CHIPS = [
  ["today", "Bugun"],
  ["week", "Hafta"],
  ["month", "Oy"],
  ["all", "Hammasi"],
] as const;

export function RangeFilter({
  basePath,
  range,
  from,
  to,
  keep = {},
}: {
  basePath: string;
  range: DateRange;
  from?: string;
  to?: string;
  keep?: Record<string, string>; // davr almashganda saqlanadigan boshqa parametrlar
}) {
  const href = (r?: string) => {
    const q = new URLSearchParams(keep);
    if (r) q.set("r", r);
    const s = q.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const chip = (on: boolean) =>
    `whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition ${
      on ? "bg-brand-600 text-white shadow-sm shadow-brand-600/25" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
    }`;
  return (
    <div className="mb-4">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {CHIPS.map(([k, label]) => (
          <Link key={k} href={href(k === "today" ? undefined : k)} className={chip(range.key === k)} scroll={false}>
            {label}
          </Link>
        ))}
        <details className="relative">
          <summary className={`${chip(range.key === "custom")} flex cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden`}>
            <CalendarDays size={15} />
            {range.key === "custom" ? range.label : "Sana tanlash"}
          </summary>
          <form
            action={basePath}
            method="get"
            className="absolute left-0 top-full z-20 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl"
          >
            <input type="hidden" name="r" value="custom" />
            {Object.entries(keep).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            <label className="mb-3 block text-sm text-slate-600">
              Dan
              <input
                type="date"
                name="from"
                required
                defaultValue={from}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none focus:border-brand-500"
              />
            </label>
            <label className="mb-3 block text-sm text-slate-600">
              Gacha (ixtiyoriy)
              <input
                type="date"
                name="to"
                defaultValue={to}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none focus:border-brand-500"
              />
            </label>
            <button className="min-h-11 w-full rounded-xl bg-brand-600 font-semibold text-white">Ko'rsatish</button>
          </form>
        </details>
      </div>
    </div>
  );
}
