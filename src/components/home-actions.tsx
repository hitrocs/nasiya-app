"use client";

import { useState } from "react";
import { Plus, HandCoins } from "lucide-react";
import { TxnDialog } from "@/components/txn-dialog";

export function HomeActions() {
  const [open, setOpen] = useState<"debt" | "pay" | null>(null);
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setOpen("debt")}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-rose-600 font-semibold text-white shadow-md shadow-rose-600/25 active:bg-rose-700"
        >
          <Plus size={20} /> Nasiya qo'shish
        </button>
        <button
          type="button"
          onClick={() => setOpen("pay")}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-emerald-600 font-semibold text-white shadow-md shadow-emerald-600/25 active:bg-emerald-700"
        >
          <HandCoins size={20} /> To'lov qilish
        </button>
      </div>
      {open && <TxnDialog type={open} onClose={() => setOpen(null)} />}
    </>
  );
}
