"use client";

import { useEffect, useState } from "react";
import { createCustomer, searchCustomersAction, updateCustomer } from "@/app/actions/customers";
import { AmountInput, Button, Field, Modal, PhoneInput, inputCls } from "@/components/ui";
import { useToast } from "@/components/toast";
import { formatPhone, isValidPhone, phoneDigits } from "@/lib/format";
import type { CustomerLite } from "@/lib/types";

export function CustomerFormDialog({
  existing,
  phoneOnly = false,
  onClose,
}: {
  existing?: { id: string; name: string; phone: string | null; note: string | null; creditLimit?: number | null };
  phoneOnly?: boolean; // xodim: faqat yo'q raqamni qo'sha oladi
  onClose: () => void;
}) {
  const toast = useToast();
  const isNew = !existing;
  const [name, setName] = useState(existing?.name ?? "");
  const [phone, setPhone] = useState(existing?.phone ? formatPhone(existing.phone) : "");
  const [note, setNote] = useState(existing?.note ?? "");
  const [limit, setLimit] = useState(existing?.creditLimit ? String(existing.creditLimit) : "");
  const [simFound, setSimFound] = useState<{ q: string; items: CustomerLite[] }>({ q: "", items: [] });
  const [phoneFound, setPhoneFound] = useState<{ q: string; items: CustomerLite[] }>({ q: "", items: [] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const term = name.trim();
  const similar = isNew && simFound.q === term ? simFound.items : [];
  const phoneKey = isValidPhone(phone) ? phoneDigits(phone) : "";
  const phoneTaken = phoneFound.q === phoneKey && phoneKey ? phoneFound.items : [];

  // Yangi mijoz qo'shishda: shu ismdagi mijoz bormi? (jonli, bazadan)
  useEffect(() => {
    if (!isNew || term.length < 2) return;
    let live = true;
    const t = setTimeout(async () => {
      try {
        const items = await searchCustomersAction(term);
        if (live) setSimFound({ q: term, items });
      } catch {
        /* jim */
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [term, isNew]);

  // Telefon allaqachon boshqa mijozda bormi?
  useEffect(() => {
    if (!phoneKey) return;
    let live = true;
    const t = setTimeout(async () => {
      try {
        const r = await searchCustomersAction(phoneKey);
        if (live) setPhoneFound({ q: phoneKey, items: r.filter((c) => c.id !== existing?.id && phoneDigits(c.phone) === phoneKey) });
      } catch {
        /* jim */
      }
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [phoneKey, existing?.id]);

  const exact = similar.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase());

  async function save() {
    setError("");
    if (name.trim().length < 2) return setError("Ismni kiriting");
    if ((isNew || phoneOnly) && !isValidPhone(phone)) return setError("Telefon raqami majburiy: +998 XX XXX XX XX");
    setBusy(true);
    try {
      const res = isNew
        ? await createCustomer({ name, phone, note })
        : await updateCustomer(existing!.id, {
            name,
            phone,
            note,
            ...(phoneOnly ? {} : { creditLimit: limit ? parseInt(limit, 10) : null }),
          });
      if (res.ok) {
        toast(res.message, "success");
        onClose();
      } else {
        setError(res.error);
        toast(res.error, "error");
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Xatolik";
      setError(msg);
      toast(msg, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={isNew ? "Yangi mijoz" : phoneOnly ? "Telefon raqamini qo'shish" : "Tahrirlash"} onClose={busy ? () => {} : onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Ism">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoFocus={isNew} maxLength={80} disabled={phoneOnly} />
        </Field>

        {isNew && similar.length > 0 && (
          <div className={`-mt-2 mb-4 rounded-xl border px-3 py-2 text-sm ${exact ? "border-debt-200 bg-debt-50 text-debt-800" : "border-accent-200 bg-accent-50 text-accent-900"}`}>
            <div className="text-xs font-semibold">
              {exact ? "Bu ismdagi mijoz allaqachon bor:" : "O'xshash ismli mijozlar bor:"}
            </div>
            {similar.slice(0, 4).map((c) => (
              <div key={c.id} className="mt-0.5">
                • {c.name} <span className="text-xs opacity-70">{c.phone}</span>
              </div>
            ))}
          </div>
        )}

        <Field
          label={isNew || phoneOnly ? "Telefon (majburiy)" : "Telefon"}
          hint={isNew || phoneOnly ? "Xabarnoma shu raqamga yuboriladi" : "Eski mijozlar uchun majburiy emas"}
        >
          <PhoneInput value={phone} onChange={setPhone} />
        </Field>
        {phoneTaken.length > 0 && (
          <div className="-mt-2 mb-4 rounded-xl border border-accent-200 bg-accent-50 px-3 py-2 text-xs text-accent-900">
            Bu raqam boshqa mijozda ham bor: {phoneTaken.map((c) => c.name).join(", ")}
          </div>
        )}

        {!phoneOnly && (
          <Field label="Izoh">
            <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
          </Field>
        )}

        {!isNew && !phoneOnly && (
          <Field label="Nasiya limiti (so'm)" hint="Bo'sh qoldirilsa, Sozlamalardagi umumiy limit ishlaydi">
            <AmountInput value={limit} onChange={setLimit} />
          </Field>
        )}

        {error && <p className="mb-3 rounded-xl bg-debt-50 px-3 py-2 text-sm font-medium text-debt-700">{error}</p>}
        <Button type="submit" loading={busy} className="w-full">
          Saqlash
        </Button>
      </form>
    </Modal>
  );
}
