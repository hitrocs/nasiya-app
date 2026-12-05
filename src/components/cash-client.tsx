"use client";

import { useRef, useState } from "react";
import { CalendarCheck, Minus, Plus, Smartphone, Trash2 } from "lucide-react";
import { addCashEntry, deleteCashEntry, saveClosing } from "@/app/actions/cash";
import { AmountInput, Button, ConfirmDialog, Empty, Field, Modal, inputCls } from "@/components/ui";
import { useToast } from "@/components/toast";
import { useCanDelete, useMe } from "@/components/me";
import { fmt, fmtTime, parseAmount } from "@/lib/format";
import { newId } from "@/lib/id";
import {
  EXPENSE_CATEGORIES,
  METHODS,
  METHOD_LABEL,
  SALE_CATEGORY,
  categoryLabel,
  computeDay,
  dayLabel,
  type Closing,
  type DayFlows,
  type ExpenseCategory,
  type Method,
} from "@/lib/kassa";
import type { CashEntry } from "@/lib/types";

const chip = (on: boolean) =>
  `min-h-10 rounded-xl border px-3 text-sm font-semibold transition ${
    on ? "border-brand bg-brand text-white shadow-sm" : "border-slate-200 bg-white text-slate-700 active:bg-slate-50"
  }`;

// ---------- Tugmalar ----------
type EntryKind = "click" | "in" | "out";

export function KassaActions({ day, isToday, flows, closing }: { day: string; isToday: boolean; flows: DayFlows; closing: Closing | null }) {
  const [open, setOpen] = useState<EntryKind | "close" | null>(null);
  const btn = "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-sm font-semibold sm:flex-row sm:gap-2 sm:text-base";
  return (
    <>
      <div className="mb-5 grid grid-cols-3 gap-2.5">
        <button type="button" onClick={() => setOpen("click")} className={`${btn} bg-[#6a4ce2] text-white shadow-md shadow-[#6a4ce2]/25 active:brightness-95`}>
          <Smartphone size={20} /> Click to'lov
        </button>
        <button type="button" onClick={() => setOpen("out")} className={`${btn} bg-debt-600 text-white shadow-md shadow-debt-600/25 active:bg-debt-700`}>
          <Minus size={20} /> Chiqim
        </button>
        <button type="button" onClick={() => setOpen("in")} className={`${btn} border-2 border-brand-600 bg-white text-brand-700 active:bg-brand-50`}>
          <Plus size={20} /> Boshqa kirim
        </button>
        <button
          type="button"
          onClick={() => setOpen("close")}
          className="col-span-3 flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-brand-600 font-semibold text-white shadow-md shadow-brand-600/25 active:bg-brand-700"
        >
          <CalendarCheck size={20} /> {closing ? "Kun yakunini tahrirlash" : isToday ? "Kunni yopish" : `${dayLabel(day)} kunini yopish`}
        </button>
      </div>
      {open && open !== "close" && <EntryDialog kind={open} day={day} isToday={isToday} onClose={() => setOpen(null)} />}
      {open === "close" && <ClosingDialog day={day} flows={flows} closing={closing} onClose={() => setOpen(null)} />}
    </>
  );
}

// ---------- Click to'lov / chiqim / boshqa kirim ----------
const ENTRY_TITLE: Record<EntryKind, string> = { click: "Click to'lov", out: "Chiqim", in: "Savdodan boshqa kirim (naqd)" };

function EntryDialog({ kind, day, isToday, onClose }: { kind: EntryKind; day: string; isToday: boolean; onClose: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [method, setMethod] = useState<Method>("naqd");
  const [category, setCategory] = useState<ExpenseCategory | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useRef(newId());
  const isOut = kind === "out";

  async function submit() {
    setError("");
    const amt = parseAmount(amount);
    if (isOut && !category) return setError("Chiqim turini tanlang");
    if (!amt) return setError("Summani kiriting");
    setBusy(true);
    try {
      const r = await addCashEntry({
        id: id.current,
        type: isOut ? "out" : "in",
        amount: amt,
        note: note.trim(),
        method: isOut ? method : kind === "click" ? "click" : "naqd",
        category: isOut ? (category as ExpenseCategory) : kind === "click" ? "savdo" : undefined,
        day: isToday ? undefined : day,
      });
      toast(r.message, r.ok ? "success" : "error");
      if (r.ok) onClose();
      else setError(r.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={ENTRY_TITLE[kind]} onClose={busy ? () => {} : onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {!isToday && <p className="mb-3 rounded-xl bg-accent-50 px-3 py-2 text-sm text-accent-900">Sana: {dayLabel(day)}</p>}
        {isOut && (
          <div className="mb-4">
            <span className="mb-1.5 block text-sm font-medium text-slate-600">Nima uchun?</span>
            <div className="grid grid-cols-2 gap-2">
              {EXPENSE_CATEGORIES.map(([k, label]) => (
                <button key={k} type="button" onClick={() => setCategory(k)} className={chip(category === k)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        {kind === "click" && (
          <p className="mb-3 text-xs text-slate-500">Mijoz Click orqali to'laganda darhol kiriting. Nasiya to'lovi bo'lsa, bu yerga emas, mijoz kartasidan «Click» usuli bilan kiriting.</p>
        )}
        {kind === "in" && (
          <p className="mb-3 text-xs text-slate-500">
            Kassaga savdodan tashqari tushgan naqd pul: masalan egasi qaytim uchun pul qo'ydi. Bu summa kechki sanoqdan ayiriladi.
          </p>
        )}
        <Field label="Summa">
          <AmountInput value={amount} onChange={setAmount} autoFocus={!isOut} />
        </Field>
        {isOut && (
          <div className="mb-4">
            <span className="mb-1.5 block text-sm font-medium text-slate-600">Qayerdan to'landi?</span>
            <div className="grid grid-cols-4 gap-2">
              {METHODS.map((m) => (
                <button key={m} type="button" onClick={() => setMethod(m)} className={chip(method === m) + " px-1"}>
                  {METHOD_LABEL[m]}
                </button>
              ))}
            </div>
          </div>
        )}
        <Field label="Izoh">
          <input
            className={inputCls}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={isOut ? "masalan: Coca-Cola, non" : "ixtiyoriy"}
            maxLength={200}
          />
        </Field>
        {error && <p className="mb-3 rounded-xl bg-debt-50 px-3 py-2 text-sm font-medium text-debt-700">{error}</p>}
        <Button type="submit" tone={isOut ? "danger" : "primary"} loading={busy} className="w-full">
          Saqlash
        </Button>
      </form>
    </Modal>
  );
}

// ---------- Kun yopish ----------
function ClosingDialog({ day, flows, closing, onClose }: { day: string; flows: DayFlows; closing: Closing | null; onClose: () => void }) {
  const toast = useToast();
  const str = (n: number | null | undefined) => (n ? String(n) : "");
  const [cash, setCash] = useState(str(closing?.closing_cash));
  const [humo, setHumo] = useState(str(closing?.humo));
  const [uzcard, setUzcard] = useState(str(closing?.uzcard));
  const [note, setNote] = useState(closing?.note ?? "");
  const [busy, setBusy] = useState(false);

  const n = (s: string) => parseAmount(s) || 0;
  const draft: Closing = { day, opening_cash: 0, closing_cash: n(cash), humo: n(humo), uzcard: n(uzcard), click: 0, note: null, closed_by: null };
  const preview = computeDay(flows, draft);

  async function save() {
    if (!cash) return toast("Kassadagi naqd summasini kiriting", "error");
    setBusy(true);
    try {
      const r = await saveClosing({ day, closing_cash: draft.closing_cash, humo: draft.humo, uzcard: draft.uzcard, note: note.trim() || undefined });
      toast(r.message, r.ok ? "success" : "error");
      if (r.ok) onClose();
    } finally {
      setBusy(false);
    }
  }

  const s = preview.sales!;
  const naqdHint = [
    flows.out.naqd ? `+ ${fmt(flows.out.naqd)} naqd chiqim` : "",
    flows.inc.naqd ? `− ${fmt(flows.inc.naqd)} boshqa kirim` : "",
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <Modal title={`Kunni yopish · ${dayLabel(day)}`} onClose={busy ? () => {} : onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Kassadagi naqd pul (sanang)">
          <AmountInput value={cash} onChange={setCash} autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-x-3">
          <Field label="Humo (terminal jami)">
            <AmountInput value={humo} onChange={setHumo} />
          </Field>
          <Field label="Uzcard (terminal jami)">
            <AmountInput value={uzcard} onChange={setUzcard} />
          </Field>
        </div>
        <div className="mb-4 flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 text-sm">
          <span>
            <span className="font-medium text-slate-700">Click</span>
            <span className="block text-[11px] text-slate-400">kun davomida kiritilganlar, avtomatik</span>
          </span>
          <span className="tabular font-bold">{fmt(preview.click)}</span>
        </div>
        <Field label="Izoh">
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="ixtiyoriy" />
        </Field>

        <div className="mb-4 rounded-2xl bg-slate-50 p-3 text-sm">
          <div className="mb-1 font-semibold text-slate-700">Kunlik savdo</div>
          <Row label="Naqd" value={s.naqd} hint={naqdHint ? `kassadagi ${fmt(draft.closing_cash)} ${naqdHint}` : undefined} />
          <Row label="Uzcard" value={s.uzcard} />
          <Row label="Humo" value={s.humo} />
          <Row label="Click" value={s.click} />
          <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold">
            <span>Jami savdo</span>
            <span className="tabular">{fmt(preview.total ?? 0)} so'm</span>
          </div>
          {preview.nasiya > 0 && <div className="mt-1 text-xs text-slate-500">Nasiyaga berildi (savdoga qo'shilmaydi): {fmt(preview.nasiya)}</div>}
          {preview.warnings.map((w) => (
            <p key={w} className="mt-2 rounded-lg bg-debt-50 px-2 py-1.5 text-xs font-medium text-debt-700">
              {w}
            </p>
          ))}
        </div>

        <Button type="submit" loading={busy} className="w-full">
          {closing ? "Saqlash" : "Kunni yopish"}
        </Button>
      </form>
    </Modal>
  );
}

function Row({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="py-0.5">
      <div className="flex justify-between">
        <span className="text-slate-600">{label}</span>
        <span className={`tabular font-semibold ${value < 0 ? "text-debt-600" : "text-slate-900"}`}>{fmt(value)}</span>
      </div>
      {hint && <div className="text-[11px] text-slate-400">{hint}</div>}
    </div>
  );
}

// ---------- Yozuvlar ro'yxati ----------
export function CashList({ entries, empty = "Yozuv yo'q" }: { entries: CashEntry[]; empty?: string }) {
  const toast = useToast();
  const canDelete = useCanDelete();
  const me = useMe();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!confirm) return;
    setBusy(true);
    try {
      const r = await deleteCashEntry(confirm);
      toast(r.message, r.ok ? "success" : "error");
      if (r.ok) setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-sm">
        {entries.map((e) => (
          <div key={e.id} className={`flex items-center justify-between gap-3 px-4 py-3 ${e.deleted ? "opacity-40" : ""}`}>
            <div className={`min-w-0 ${e.deleted ? "line-through" : ""}`}>
              <div className="text-sm font-medium text-slate-800">
                {e.type === "out" ? categoryLabel(e.category) : e.category === SALE_CATEGORY ? "Click to'lov" : "Boshqa kirim"}
                {e.deleted && " (o'chirilgan)"}
              </div>
              <div className="truncate text-xs text-slate-400">
                {fmtTime(e.date)} · {METHOD_LABEL[(e.method as Method) ?? "naqd"] ?? "Naqd"}
                {e.note ? ` · ${e.note}` : ""}
                {me.role === "admin" && e.created_by ? ` · ${e.created_by}` : ""}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <span className={`tabular font-bold ${e.type === "in" ? "text-brand-600" : "text-debt-600"}`}>
                {e.type === "in" ? "+" : "−"}
                {fmt(e.amount)}
              </span>
              {!e.deleted && canDelete(e) && (
                <button
                  type="button"
                  onClick={() => setConfirm(e.id)}
                  aria-label="O'chirish"
                  className="-mr-2 rounded-full p-2.5 text-slate-300 hover:bg-slate-100 hover:text-debt-500"
                >
                  <Trash2 size={17} />
                </button>
              )}
            </div>
          </div>
        ))}
        {entries.length === 0 && <Empty>{empty}</Empty>}
      </div>
      {confirm && (
        <ConfirmDialog
          title="O'chirish"
          message="Bu yozuv o'chirilsinmi? Tarixda iz qoladi."
          busy={busy}
          onConfirm={remove}
          onClose={() => !busy && setConfirm(null)}
        />
      )}
    </>
  );
}
