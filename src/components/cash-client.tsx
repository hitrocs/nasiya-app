"use client";

import { useMemo, useRef, useState } from "react";
import { CalendarCheck, Minus, Plus, Trash2 } from "lucide-react";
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
export function KassaActions({
  day,
  isToday,
  flows,
  closing,
  prevClosingCash,
}: {
  day: string;
  isToday: boolean;
  flows: DayFlows;
  closing: Closing | null;
  prevClosingCash: number | null;
}) {
  const [open, setOpen] = useState<"in" | "out" | "close" | null>(null);
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setOpen("out")}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-debt-600 font-semibold text-white shadow-md shadow-debt-600/25 active:bg-debt-700"
        >
          <Minus size={20} /> Chiqim
        </button>
        <button
          type="button"
          onClick={() => setOpen("in")}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-brand-600 bg-white font-semibold text-brand-700 active:bg-brand-50"
        >
          <Plus size={20} /> Boshqa kirim
        </button>
        <button
          type="button"
          onClick={() => setOpen("close")}
          className="col-span-2 flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-brand-600 font-semibold text-white shadow-md shadow-brand-600/25 active:bg-brand-700"
        >
          <CalendarCheck size={20} /> {closing ? "Kun yakunini tahrirlash" : isToday ? "Kunni yopish" : `${dayLabel(day)} kunini yopish`}
        </button>
      </div>
      {(open === "in" || open === "out") && <EntryDialog type={open} day={day} isToday={isToday} onClose={() => setOpen(null)} />}
      {open === "close" && (
        <ClosingDialog day={day} flows={flows} closing={closing} prevClosingCash={prevClosingCash} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

// ---------- Chiqim / boshqa kirim ----------
function EntryDialog({ type, day, isToday, onClose }: { type: "in" | "out"; day: string; isToday: boolean; onClose: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [method, setMethod] = useState<Method>("naqd");
  const [category, setCategory] = useState<ExpenseCategory | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useRef(newId());
  const isOut = type === "out";

  async function submit() {
    setError("");
    const amt = parseAmount(amount);
    if (isOut && !category) return setError("Chiqim turini tanlang");
    if (!amt) return setError("Summani kiriting");
    setBusy(true);
    try {
      const r = await addCashEntry({
        id: id.current,
        type,
        amount: amt,
        note: note.trim(),
        method,
        category: isOut ? (category as ExpenseCategory) : undefined,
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
    <Modal title={isOut ? "Chiqim" : "Savdodan boshqa kirim"} onClose={busy ? () => {} : onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {!isToday && <p className="mb-3 rounded-xl bg-accent-50 px-3 py-2 text-sm text-accent-900">Sana: {dayLabel(day)}</p>}
        {isOut ? (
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
        ) : (
          <p className="mb-3 text-xs text-slate-500">
            Masalan: egasi kassaga pul qo'ydi, qaytim uchun mayda pul. Nasiya to'lovini bu yerga emas, mijoz kartasidan kiriting.
          </p>
        )}
        <Field label="Summa">
          <AmountInput value={amount} onChange={setAmount} autoFocus={!isOut} />
        </Field>
        <div className="mb-4">
          <span className="mb-1.5 block text-sm font-medium text-slate-600">{isOut ? "Qayerdan to'landi?" : "Qanday keldi?"}</span>
          <div className="grid grid-cols-4 gap-2">
            {METHODS.map((m) => (
              <button key={m} type="button" onClick={() => setMethod(m)} className={chip(method === m) + " px-1"}>
                {METHOD_LABEL[m]}
              </button>
            ))}
          </div>
        </div>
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
function ClosingDialog({
  day,
  flows,
  closing,
  prevClosingCash,
  onClose,
}: {
  day: string;
  flows: DayFlows;
  closing: Closing | null;
  prevClosingCash: number | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const str = (n: number | null | undefined) => (n ? String(n) : "");
  const [opening, setOpening] = useState(str(closing?.opening_cash ?? prevClosingCash));
  const [cash, setCash] = useState(str(closing?.closing_cash));
  const [humo, setHumo] = useState(str(closing?.humo));
  const [uzcard, setUzcard] = useState(str(closing?.uzcard));
  const [click, setClick] = useState(str(closing?.click));
  const [note, setNote] = useState(closing?.note ?? "");
  const [busy, setBusy] = useState(false);

  const n = (s: string) => parseAmount(s) || 0;
  const draft: Closing = {
    day,
    opening_cash: n(opening),
    closing_cash: n(cash),
    humo: n(humo),
    uzcard: n(uzcard),
    click: n(click),
    note: null,
    closed_by: null,
  };
  const preview = useMemo(() => computeDay(flows, draft), [flows, draft.opening_cash, draft.closing_cash, draft.humo, draft.uzcard, draft.click]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    if (!cash) return toast("Kechki naqd summasini kiriting", "error");
    setBusy(true);
    try {
      const r = await saveClosing({ ...draft, note: note.trim() || undefined });
      toast(r.message, r.ok ? "success" : "error");
      if (r.ok) onClose();
    } finally {
      setBusy(false);
    }
  }

  const s = preview.sales!;
  return (
    <Modal title={`Kunni yopish · ${dayLabel(day)}`} onClose={busy ? () => {} : onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="grid grid-cols-2 gap-x-3">
          <Field label="Ertalab kassada (naqd)" hint={prevClosingCash != null && !closing ? "Kechagi yakundan olindi" : undefined}>
            <AmountInput value={opening} onChange={setOpening} />
          </Field>
          <Field label="Hozir kassada (sanang)">
            <AmountInput value={cash} onChange={setCash} autoFocus />
          </Field>
          <Field label="Humo (terminal jami)">
            <AmountInput value={humo} onChange={setHumo} />
          </Field>
          <Field label="Uzcard (terminal jami)">
            <AmountInput value={uzcard} onChange={setUzcard} />
          </Field>
          <Field label="Click (ilova jami)">
            <AmountInput value={click} onChange={setClick} />
          </Field>
          <Field label="Izoh">
            <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="ixtiyoriy" />
          </Field>
        </div>

        <div className="mb-4 rounded-2xl bg-slate-50 p-3 text-sm">
          <div className="mb-1 font-semibold text-slate-700">Hisob</div>
          <Row label="Naqd savdo" value={s.naqd} hint="kechki − ertalabki + naqd chiqim − boshqa kirim − naqd qaytgan nasiya" />
          <Row label="Humo savdo" value={s.humo} hint={flows.pay.humo ? `terminaldan ${fmt(flows.pay.humo)} qaytgan nasiya ayirildi` : undefined} />
          <Row label="Uzcard savdo" value={s.uzcard} hint={flows.pay.uzcard ? `${fmt(flows.pay.uzcard)} qaytgan nasiya ayirildi` : undefined} />
          <Row label="Click savdo" value={s.click} hint={flows.pay.click ? `${fmt(flows.pay.click)} qaytgan nasiya ayirildi` : undefined} />
          <Row label="Nasiyaga berildi" value={s.nasiya} hint="nasiya bo'limidan avtomatik" />
          <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold">
            <span>Jami savdo</span>
            <span className="tabular">{fmt(preview.total ?? 0)} so'm</span>
          </div>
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
                {e.type === "out" ? categoryLabel(e.category) : "Boshqa kirim"}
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
