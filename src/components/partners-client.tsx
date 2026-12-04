"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, Plus, Trash2 } from "lucide-react";
import { addPartnerTxn, createPartner, deletePartnerTxn } from "@/app/actions/partners";
import { AmountDialog } from "@/components/amount-dialog";
import { Button, ConfirmDialog, Empty, Field, Modal, PhoneInput, inputCls } from "@/components/ui";
import { useToast } from "@/components/toast";
import { fmt, fmtDate, fmtTime } from "@/lib/format";
import type { PartnerRow, PartnerTxn } from "@/lib/types";

export function PartnersList({ partners }: { partners: PartnerRow[] }) {
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setError("");
    setBusy(true);
    try {
      const r = await createPartner({ name, phone });
      toast(r.message, r.ok ? "success" : "error");
      if (r.ok) {
        setAdding(false);
        setName("");
        setPhone("");
      } else setError(r.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xatolik");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">
          Hamkorlar <span className="text-base font-normal text-slate-400">({partners.length} ta)</span>
        </h1>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm shadow-emerald-600/25 active:bg-emerald-700"
        >
          <Plus size={18} /> Yangi
        </button>
      </div>

      <div className="mb-4 rounded-[1.5rem] bg-gradient-to-br from-indigo-500 to-blue-600 p-5 text-white shadow-lg shadow-indigo-600/20">
        <div className="text-sm font-medium text-indigo-100">Hamkorlarga jami qarzim</div>
        <div className="tabular mt-1 text-3xl font-bold">
          {fmt(partners.reduce((s, p) => s + Math.max(0, p.balance), 0))} <span className="text-lg font-medium text-indigo-100">so'm</span>
        </div>
      </div>

      <div className="space-y-2">
        {partners.map((p) => (
          <Link
            key={p.id}
            href={`/hamkorlar/${p.id}`}
            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white px-4 py-3 shadow-sm active:bg-slate-50"
          >
            <div className="min-w-0">
              <div className="truncate font-semibold">{p.name}</div>
              <div className="text-xs text-slate-400">{p.phone || "—"}</div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={`tabular font-bold ${p.balance > 0 ? "text-indigo-600" : "text-slate-300"}`}>{fmt(p.balance)}</span>
              <ChevronRight size={16} className="text-slate-300" />
            </div>
          </Link>
        ))}
        {partners.length === 0 && <Empty>Hamkor yo'q</Empty>}
      </div>

      {adding && (
        <Modal title="Yangi hamkor" onClose={() => !busy && setAdding(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Field label="Nom">
              <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} />
            </Field>
            <Field label="Telefon">
              <PhoneInput value={phone} onChange={setPhone} />
            </Field>
            {error && <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{error}</p>}
            <Button type="submit" loading={busy} className="w-full">
              Saqlash
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function PartnerActions({ partnerId }: { partnerId: string }) {
  const [open, setOpen] = useState<"buy" | "pay" | null>(null);
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setOpen("buy")}
          className="min-h-12 rounded-xl bg-indigo-600 font-semibold text-white shadow-sm shadow-indigo-600/25 active:bg-indigo-700"
        >
          + Nasiya qo'shish
        </button>
        <button
          type="button"
          onClick={() => setOpen("pay")}
          className="min-h-12 rounded-xl bg-emerald-600 font-semibold text-white shadow-sm shadow-emerald-600/25 active:bg-emerald-700"
        >
          To'lov qilish
        </button>
      </div>
      {open && (
        <AmountDialog
          title={open === "buy" ? "Nasiya qo'shish" : "To'lov qilish"}
          label={open === "buy" ? "Nasiya summasi (qarz oshadi)" : "To'lov summasi (qarz kamayadi)"}
          tone={open === "buy" ? "indigo" : "primary"}
          onSubmit={(v) => addPartnerTxn({ id: v.id, partnerId, type: open, amount: v.amount, note: v.note })}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

export function PartnerHistory({ txns }: { txns: PartnerTxn[] }) {
  const toast = useToast();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!confirm) return;
    setBusy(true);
    try {
      const r = await deletePartnerTxn(confirm);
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
        {txns.map((t) => (
          <div
            key={t.id}
            className={`flex items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white px-4 py-3 shadow-sm ${t.deleted ? "opacity-40" : ""}`}
          >
            <div className={`min-w-0 ${t.deleted ? "line-through" : ""}`}>
              <div className="text-sm font-medium text-slate-700">
                {t.type === "buy" ? "Nasiya (mol olindi)" : "To'lov qilindi"}
                {t.deleted && " (o'chirilgan)"}
              </div>
              <div className="truncate text-xs text-slate-400">
                {fmtDate(t.date)} {fmtTime(t.date)}
                {t.note ? ` · ${t.note}` : ""}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <span className={`tabular font-bold ${t.deleted ? "line-through" : ""} ${t.type === "buy" ? "text-indigo-600" : "text-emerald-600"}`}>
                {t.type === "buy" ? "+" : "−"}
                {fmt(t.amount)}
              </span>
              {!t.deleted && (
                <button
                  type="button"
                  onClick={() => setConfirm(t.id)}
                  aria-label="Amalni o'chirish"
                  className="-mr-2 rounded-full p-2.5 text-slate-300 hover:bg-slate-100 hover:text-rose-500"
                >
                  <Trash2 size={17} />
                </button>
              )}
            </div>
          </div>
        ))}
        {txns.length === 0 && <Empty>Tarix yo'q</Empty>}
      </div>
      {confirm && (
        <ConfirmDialog
          title="Amalni o'chirish"
          message="Bu amal o'chirilsinmi? Tarixda iz qoladi, lekin balansdan chiqadi."
          busy={busy}
          onConfirm={remove}
          onClose={() => !busy && setConfirm(null)}
        />
      )}
    </>
  );
}
