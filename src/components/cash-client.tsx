"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { addCashEntry, deleteCashEntry } from "@/app/actions/cash";
import { AmountDialog } from "@/components/amount-dialog";
import { ConfirmDialog, Empty } from "@/components/ui";
import { useToast } from "@/components/toast";
import { fmt, fmtDate, fmtTime } from "@/lib/format";
import type { CashEntry } from "@/lib/types";

export function CashActions() {
  const [open, setOpen] = useState<"in" | "out" | null>(null);
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setOpen("out")}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-rose-600 font-semibold text-white shadow-md shadow-rose-600/25 active:bg-rose-700"
        >
          <Plus size={20} /> Chiqim qo'shish
        </button>
        <button
          type="button"
          onClick={() => setOpen("in")}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-emerald-600 font-semibold text-white shadow-md shadow-emerald-600/25 active:bg-emerald-700"
        >
          <Plus size={20} /> Kirim qo'shish
        </button>
      </div>
      {open && (
        <AmountDialog
          title={open === "out" ? "Chiqim qo'shish" : "Kirim qo'shish"}
          label={open === "out" ? "Chiqim summasi" : "Kirim / savdo summasi"}
          tone={open === "out" ? "danger" : "primary"}
          onSubmit={(v) => addCashEntry({ id: v.id, type: open, amount: v.amount, note: v.note })}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

export function CashList({ entries }: { entries: CashEntry[] }) {
  const toast = useToast();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!confirm) return;
    setBusy(true);
    try {
      const r = await deleteCashEntry(confirm);
      toast(r.message, r.ok ? "success" : "error");
      if (r.ok) setConfirm(null);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Xatolik", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="space-y-2">
        {entries.map((e) => (
          <div
            key={e.id}
            className={`flex items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white px-4 py-3 shadow-sm ${e.deleted ? "opacity-40" : ""}`}
          >
            <div className={`min-w-0 ${e.deleted ? "line-through" : ""}`}>
              <div className="text-sm font-medium text-slate-700">
                {e.type === "in" ? "Kirim" : "Chiqim"}
                {e.deleted && " (o'chirilgan)"}
              </div>
              <div className="truncate text-xs text-slate-400">
                {fmtDate(e.date)} {fmtTime(e.date)}
                {e.note ? ` · ${e.note}` : ""}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <span className={`tabular font-bold ${e.deleted ? "line-through" : ""} ${e.type === "in" ? "text-emerald-600" : "text-rose-600"}`}>
                {e.type === "in" ? "+" : "−"}
                {fmt(e.amount)}
              </span>
              {!e.deleted && (
                <button
                  type="button"
                  onClick={() => setConfirm(e.id)}
                  aria-label="Amalni o'chirish"
                  className="-mr-2 rounded-full p-2.5 text-slate-300 hover:bg-slate-100 hover:text-rose-500"
                >
                  <Trash2 size={17} />
                </button>
              )}
            </div>
          </div>
        ))}
        {entries.length === 0 && <Empty>Bu davrda amal yo'q</Empty>}
      </div>
      {confirm && (
        <ConfirmDialog
          title="Amalni o'chirish"
          message="Bu amal o'chirilsinmi? Tarixda iz qoladi."
          busy={busy}
          onConfirm={remove}
          onClose={() => !busy && setConfirm(null)}
        />
      )}
    </>
  );
}
