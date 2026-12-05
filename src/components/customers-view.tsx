"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { PhoneOff, Plus, Search, Send } from "lucide-react";
import { CustomerFormDialog } from "@/components/customer-form-dialog";
import { Empty, inputCls } from "@/components/ui";
import { isValidPhone, phoneDigits, signed } from "@/lib/format";
import { OVERDUE_DAYS, debtAgeDays, effectiveLimit } from "@/lib/debt";
import { STATUS, customerStatus, type StatusKey } from "@/lib/status";
import type { CustomerRow } from "@/lib/types";

export type Sort = "all" | "debtors" | "overdue" | "trusted" | "black" | "most" | "least" | "nophone";

const FILTERS: [Sort, string][] = [
  ["all", "Hammasi"],
  ["debtors", "Faqat qarzdorlar"],
  ["overdue", `${OVERDUE_DAYS}+ kun to'lamagan`],
  ["trusted", "Ishonchli"],
  ["black", "Qora ro'yxat"],
  ["most", "Eng ko'p"],
  ["least", "Eng oz"],
  ["nophone", "Raqami yo'q"],
];

export function CustomersView({
  customers,
  initialSort = "all",
  defaultLimit = null,
}: {
  customers: CustomerRow[];
  initialSort?: Sort;
  defaultLimit?: number | null;
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>(initialSort);
  // Qarz yoshi bir marta hisoblanadi (sahifa ochilgan vaqt bo'yicha)
  const [now] = useState(() => Date.now());
  const ages = useMemo(() => new Map(customers.map((c) => [c.id, debtAgeDays(c, now)])), [customers, now]);
  const statuses = useMemo(() => new Map(customers.map((c) => [c.id, customerStatus(c, now)])), [customers, now]);
  const [adding, setAdding] = useState(false);

  const noPhoneDebtors = useMemo(() => customers.filter((c) => c.balance < 0 && !isValidPhone(c.phone)).length, [customers]);
  const noPhone = useMemo(() => customers.filter((c) => !isValidPhone(c.phone)).length, [customers]);

  const list = useMemo(() => {
    let l = customers;
    const term = q.trim().toLowerCase();
    if (term) {
      const digits = phoneDigits(term);
      l = l.filter(
        (c) =>
          c.name.toLowerCase().includes(term) ||
          (digits.length >= 3 && phoneDigits(c.phone).includes(digits)) ||
          (digits.length === 6 && String(c.code ?? "") === digits),
      );
    }
    if (sort === "debtors") l = l.filter((c) => c.balance < 0);
    // Raqami yo'qlar: eng katta qarzdorlar birinchi (avval ulardan raqam so'raladi)
    if (sort === "nophone") l = l.filter((c) => !isValidPhone(c.phone)).sort((a, b) => a.balance - b.balance);
    if (sort === "trusted") l = l.filter((c) => statuses.get(c.id) === "ishonchli");
    if (sort === "black") l = l.filter((c) => ["nasiya_yoq", "mashennik"].includes(statuses.get(c.id) ?? ""));
    if (sort === "overdue")
      l = l.filter((c) => (ages.get(c.id) ?? -1) >= OVERDUE_DAYS).sort((a, b) => (ages.get(b.id) ?? 0) - (ages.get(a.id) ?? 0));
    if (sort === "most") l = [...l].sort((a, b) => a.balance - b.balance);
    if (sort === "least") l = [...l].sort((a, b) => b.balance - a.balance);
    return l;
  }, [customers, q, sort, ages, statuses]);
  const overdueSum = useMemo(
    () => (sort === "overdue" ? list.reduce((s, c) => s + Math.max(0, -c.balance), 0) : 0),
    [list, sort],
  );

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-extrabold tracking-tight text-brand">
          Mijozlar <span className="text-base font-normal text-slate-400">({customers.length} ta)</span>
        </h1>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white shadow-sm shadow-brand-600/25 active:bg-brand-700"
        >
          <Plus size={18} /> Yangi
        </button>
      </div>

      {noPhone > 0 && (
        <button
          type="button"
          onClick={() => setSort("nophone")}
          className="mb-3 flex w-full items-center gap-3 rounded-2xl border border-accent-200 bg-accent-50 px-4 py-3 text-left text-sm text-accent-900"
        >
          <PhoneOff size={18} className="shrink-0" />
          <span>
            <b>{noPhone} ta</b> mijozda telefon raqami yo'q
            {noPhoneDebtors > 0 && <> (shulardan <b>{noPhoneDebtors} tasi qarzdor</b>)</>}. Ularga xabar bormaydi.
          </span>
        </button>
      )}

      <div className="relative mb-3">
        <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input className={inputCls + " pl-10"} placeholder="Qidirish (ism yoki raqam)" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">
        {FILTERS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSort(k)}
            className={`whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium ${
              sort === k ? "bg-brand-600 text-white shadow-sm shadow-brand-600/25" : "border border-slate-200 bg-white text-slate-600"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mb-2 text-sm text-slate-500">
        Ko'rsatilyapti: <b>{list.length} ta</b>
        {sort === "overdue" && list.length > 0 && (
          <>
            {" "}
            · jami <b className="text-debt-600">{signed(-overdueSum)}</b> so'm
          </>
        )}
      </div>

      <div className="space-y-2">
        {list.slice(0, 300).map((c) => (
          <CustomerRowCard
            key={c.id}
            c={c}
            status={statuses.get(c.id) ?? "oddiy"}
            age={ages.get(c.id) ?? null}
            overLimit={(() => {
              const lim = effectiveLimit(c.credit_limit, defaultLimit);
              return lim != null && -c.balance > lim;
            })()}
          />
        ))}
        {list.length === 0 && <Empty>Mijoz topilmadi</Empty>}
        {list.length > 300 && <p className="py-2 text-center text-xs text-slate-400">Birinchi 300 tasi ko'rsatildi. Qidiruvdan foydalaning.</p>}
      </div>

      {adding && <CustomerFormDialog onClose={() => setAdding(false)} />}
    </div>
  );
}


// Bir xil balandlikdagi mijoz qatori: avatar | ism (2 qatorgacha) + holat | summa (o'ng tomonda tekis)
const TONE: Record<StatusKey, { avatar: string; text: string }> = {
  ishonchli: { avatar: "bg-brand-50 text-brand-700", text: "text-brand-700" },
  oddiy: { avatar: "bg-slate-100 text-slate-600", text: "text-slate-500" },
  kechiktiradi: { avatar: "bg-accent-50 text-accent-800", text: "text-accent-800" },
  xavfli: { avatar: "bg-debt-50 text-debt-700", text: "text-debt-700" },
  nasiya_yoq: { avatar: "bg-debt-600 text-white", text: "text-debt-700" },
  mashennik: { avatar: "bg-slate-900 text-white", text: "text-slate-900" },
};

function initials(name: string) {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "?") + (w[1]?.[0] ?? "")).toUpperCase();
}

function CustomerRowCard({ c, status, age, overLimit }: { c: CustomerRow; status: StatusKey; age: number | null; overLimit: boolean }) {
  const tone = TONE[status];
  const hasPhone = isValidPhone(c.phone);
  const showDays = (status === "kechiktiradi" || status === "xavfli") && age != null;
  return (
    <Link
      href={`/customers/${c.id}`}
      className="flex h-[80px] items-center gap-3 rounded-2xl border border-slate-200/70 bg-white px-3.5 shadow-sm transition active:bg-slate-50"
    >
      <div className={`relative grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold ${tone.avatar}`}>
        {initials(c.name)}
        {c.tg_chat_id && (
          <span className="absolute -bottom-0.5 -right-0.5 grid size-[18px] place-items-center rounded-full bg-sky-500 text-white ring-2 ring-white" title="Telegram ulangan">
            <Send size={9} strokeWidth={2.6} />
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 text-[15px] font-semibold leading-tight text-slate-900">{c.name}</div>
        <div className="mt-1 flex items-center gap-1.5 truncate text-xs">
          {status !== "oddiy" && (
            <span className={`flex shrink-0 items-center gap-1 font-semibold ${tone.text}`}>
              <span className="size-1.5 rounded-full bg-current" />
              {STATUS[status].label}
              {showDays && <span className="tabular font-normal opacity-80">{age} kun</span>}
            </span>
          )}
          {status !== "oddiy" && <span className="text-slate-300">·</span>}
          {hasPhone ? (
            <span className="tabular truncate text-slate-400">{c.phone}</span>
          ) : (
            <span className="flex shrink-0 items-center gap-1 font-medium text-accent-700" title="Raqam yo'q">
              <PhoneOff size={12} />
              {status === "oddiy" && "Raqam yo'q"}
            </span>
          )}
        </div>
      </div>

      <div className="flex w-[6.5rem] shrink-0 flex-col items-end justify-center">
        <span
          className={`tabular text-base font-extrabold leading-tight ${
            c.balance < 0 ? "text-debt-600" : c.balance > 0 ? "text-brand-600" : "text-slate-300"
          }`}
        >
          {c.balance === 0 ? "0" : signed(c.balance)}
        </span>
        <span className="mt-0.5 text-[11px] leading-none">
          {overLimit ? (
            <span className="rounded-full bg-debt-600 px-1.5 py-0.5 font-bold text-white">limit oshgan</span>
          ) : (
            <span className="text-slate-400">{c.balance < 0 ? "qarz" : c.balance > 0 ? "haqdor" : "hisob toza"}</span>
          )}
        </span>
      </div>
    </Link>
  );
}
