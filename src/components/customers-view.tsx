"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, PhoneOff, Plus, Search, Send } from "lucide-react";
import { CustomerFormDialog } from "@/components/customer-form-dialog";
import { Empty, inputCls } from "@/components/ui";
import { isValidPhone, phoneDigits, signed } from "@/lib/format";
import type { CustomerRow } from "@/lib/types";

type Sort = "all" | "debtors" | "most" | "least" | "nophone";

const FILTERS: [Sort, string][] = [
  ["all", "Hammasi"],
  ["debtors", "Faqat qarzdorlar"],
  ["most", "Eng ko'p"],
  ["least", "Eng oz"],
  ["nophone", "Raqami yo'q"],
];

export function CustomersView({ customers }: { customers: CustomerRow[] }) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("all");
  const [adding, setAdding] = useState(false);

  const noPhoneDebtors = useMemo(() => customers.filter((c) => c.balance < 0 && !isValidPhone(c.phone)).length, [customers]);
  const noPhone = useMemo(() => customers.filter((c) => !isValidPhone(c.phone)).length, [customers]);

  const list = useMemo(() => {
    let l = customers;
    const term = q.trim().toLowerCase();
    if (term) {
      const digits = phoneDigits(term);
      l = l.filter((c) => c.name.toLowerCase().includes(term) || (digits.length >= 3 && phoneDigits(c.phone).includes(digits)));
    }
    if (sort === "debtors") l = l.filter((c) => c.balance < 0);
    if (sort === "nophone") l = l.filter((c) => !isValidPhone(c.phone));
    if (sort === "most") l = [...l].sort((a, b) => a.balance - b.balance);
    if (sort === "least") l = [...l].sort((a, b) => b.balance - a.balance);
    return l;
  }, [customers, q, sort]);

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
      </div>

      <div className="space-y-2">
        {list.slice(0, 300).map((c) => (
          <Link
            key={c.id}
            href={`/customers/${c.id}`}
            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white px-4 py-3 shadow-sm active:bg-slate-50"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate font-semibold">{c.name}</span>
                {c.tg_chat_id && <Send size={13} className="shrink-0 text-sky-500" aria-label="Telegram ulangan" />}
              </div>
              <div className="truncate text-xs text-slate-400">
                {isValidPhone(c.phone) ? c.phone : <span className="font-medium text-accent-700">Raqam yo'q</span>}
                {c.note ? ` · ${c.note}` : ""}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={`tabular font-bold ${c.balance < 0 ? "text-debt-600" : c.balance > 0 ? "text-brand-600" : "text-slate-300"}`}>
                {c.balance === 0 ? "0" : signed(c.balance)}
              </span>
              <ChevronRight size={16} className="text-slate-300" />
            </div>
          </Link>
        ))}
        {list.length === 0 && <Empty>Mijoz topilmadi</Empty>}
        {list.length > 300 && <p className="py-2 text-center text-xs text-slate-400">Birinchi 300 tasi ko'rsatildi. Qidiruvdan foydalaning.</p>}
      </div>

      {adding && <CustomerFormDialog onClose={() => setAdding(false)} />}
    </div>
  );
}
