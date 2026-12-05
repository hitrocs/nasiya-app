"use client";

import { useState } from "react";
import { HandCoins, Minus, Plus } from "lucide-react";
import { TxnDialog } from "@/components/txn-dialog";
import { EntryDialog } from "@/components/cash-client";
import { ymd } from "@/lib/kassa";

export function HomeActions() {
  const [open, setOpen] = useState<"debt" | "pay" | "out" | null>(null);
  const btn = "flex min-h-[4.5rem] flex-col items-center justify-center gap-1 rounded-2xl text-sm font-semibold shadow-md";
  return (
    <>
      <div className="mb-5 grid grid-cols-3 gap-2.5">
        <button type="button" onClick={() => setOpen("debt")} className={`${btn} bg-debt-600 text-white shadow-debt-600/25 active:bg-debt-700`}>
          <Plus size={22} /> Nasiya
        </button>
        <button type="button" onClick={() => setOpen("pay")} className={`${btn} bg-brand-600 text-white shadow-brand-600/25 active:bg-brand-700`}>
          <HandCoins size={22} /> To'lov
        </button>
        <button type="button" onClick={() => setOpen("out")} className={`${btn} bg-accent-700 text-white shadow-accent-700/25 active:bg-accent-800`}>
          <Minus size={22} /> Chiqim
        </button>
      </div>
      {(open === "debt" || open === "pay") && <TxnDialog type={open} onClose={() => setOpen(null)} />}
      {open === "out" && <EntryDialog kind="out" day={ymd()} isToday onClose={() => setOpen(null)} />}
    </>
  );
}
