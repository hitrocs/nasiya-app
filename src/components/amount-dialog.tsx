"use client";

import { useRef, useState } from "react";
import { AmountInput, Button, Field, Modal, inputCls } from "@/components/ui";
import { useToast } from "@/components/toast";
import { fmtDateTime, parseAmount } from "@/lib/format";
import { newId } from "@/lib/id";

type Tone = "primary" | "danger" | "indigo";

// Kassa va hamkorlar uchun umumiy "summa + izoh" oynasi.
// txnId bir marta yaratiladi: tugma ikki marta bosilsa ham amal bir marta yoziladi.
export function AmountDialog({
  title,
  label,
  tone,
  onSubmit,
  onClose,
}: {
  title: string;
  label: string;
  tone: Tone;
  onSubmit: (v: { id: string; amount: number; note: string }) => Promise<{ ok: boolean; message: string }>;
  onClose: () => void;
}) {
  const toast = useToast();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useRef(newId());

  async function submit() {
    setError("");
    const amt = parseAmount(amount);
    if (!amt) return setError("Summani kiriting");
    setBusy(true);
    try {
      const r = await onSubmit({ id: id.current, amount: amt, note: note.trim() });
      toast(r.message, r.ok ? "success" : "error");
      if (r.ok) onClose();
      else setError(r.message);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Xatolik";
      setError(msg);
      toast(msg, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={title} onClose={busy ? () => {} : onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Field label={label}>
          <AmountInput value={amount} onChange={setAmount} autoFocus />
        </Field>
        <Field label="Izoh">
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="ixtiyoriy" maxLength={200} />
        </Field>
        <div className="mb-4 text-xs text-slate-400">Sana: {fmtDateTime(new Date())}</div>
        {error && <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{error}</p>}
        <Button type="submit" tone={tone} loading={busy} className="w-full">
          Saqlash
        </Button>
      </form>
    </Modal>
  );
}
