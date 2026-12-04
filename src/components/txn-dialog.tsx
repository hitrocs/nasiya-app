"use client";

import { useEffect, useRef, useState } from "react";
import { MessageCircle, Phone, Plus, Search, X } from "lucide-react";
import { searchCustomersAction } from "@/app/actions/customers";
import { saveCustomerTxn, type SaveTxnResult } from "@/app/actions/txns";
import { Button, Field, AmountInput, Modal, PhoneInput, inputCls } from "@/components/ui";
import { useToast } from "@/components/toast";
import { fmt, isValidPhone, parseAmount } from "@/lib/format";
import { newId } from "@/lib/id";
import type { CustomerLite } from "@/lib/types";

type Mode = "search" | "new";

function DebtLine({ balance }: { balance: number }) {
  if (balance < 0)
    return (
      <span>
        Mavjud qarzi: <b className="text-rose-600">−{fmt(-balance)} so'm</b>
      </span>
    );
  if (balance > 0)
    return (
      <span>
        Mavjud qarzi: <b className="text-emerald-600">+{fmt(balance)} so'm</b>
      </span>
    );
  return <span className="text-slate-500">Qarzi yo'q</span>;
}

export function TxnDialog({
  type,
  fixedCustomer,
  onClose,
}: {
  type: "debt" | "pay";
  fixedCustomer?: CustomerLite;
  onClose: () => void;
}) {
  const toast = useToast();
  const isDebt = type === "debt";

  const [picked, setPicked] = useState<CustomerLite | null>(fixedCustomer ?? null);
  const [mode, setMode] = useState<Mode>("search");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; items: CustomerLite[] }>({ q: "", items: [] });
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [fixPhone, setFixPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [overpay, setOverpay] = useState<{ debt: number; surplus: number; amount: number } | null>(null);

  const txnId = useRef(newId());
  const phoneRef = useRef<HTMLDivElement>(null);

  // Jonli qidiruv: 250ms kutadi; yangi so'z kelsa eski javob tashlab yuboriladi
  const term = q.trim();
  const results = found.q === term ? found.items : [];
  const searching = !!term && found.q !== term;
  useEffect(() => {
    if (picked || mode !== "search" || !term) return;
    let live = true;
    const t = setTimeout(async () => {
      try {
        const items = await searchCustomersAction(term);
        if (live) setFound({ q: term, items });
      } catch {
        if (live) setFound({ q: term, items: [] });
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [term, picked, mode]);

  const exactExists = results.some((r) => r.name.trim().toLowerCase() === term.toLowerCase());

  const customerHasPhone = !!picked && isValidPhone(picked.phone);
  const needsPhoneFix = !!picked && !customerHasPhone;

  async function submit(overpayChoice?: "surplus" | "cap") {
    setError("");
    setPhoneError("");
    const amt = parseAmount(amount);
    if (!picked && mode === "search") return setError("Mijozni tanlang yoki yangi mijoz qo'shing");
    if (mode === "new" && !picked) {
      if (newName.trim().length < 2) return setError("Mijoz ismini kiriting");
      if (!isValidPhone(newPhone)) return setPhoneError("Telefon raqami majburiy: +998 XX XXX XX XX");
    }
    if (needsPhoneFix && !isValidPhone(fixPhone)) {
      setPhoneError("Mijozning raqami kiritilmagan. Saqlash uchun raqamni kiriting.");
      phoneRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    if (!amt) return setError("Summani kiriting");

    setBusy(true);
    let res: SaveTxnResult;
    try {
      res = await saveCustomerTxn({
        txnId: txnId.current,
        type,
        amount: amt,
        note: note.trim(),
        notify,
        overpay: overpayChoice,
        customerId: picked?.id,
        newCustomer: !picked && mode === "new" ? { name: newName.trim(), phone: newPhone } : undefined,
        phone: needsPhoneFix ? fixPhone : undefined,
      });
    } catch (e) {
      setBusy(false);
      const msg = e instanceof Error ? e.message : "Xatolik";
      setError(msg);
      toast(msg, "error");
      return;
    }
    setBusy(false);

    if (res.ok) {
      const failed = res.notify && (res.notify.status === "failed" || res.notify.status === "skipped");
      toast(res.message, failed ? "warning" : "success");
      onClose();
      return;
    }
    if ("needsOverpayChoice" in res) {
      setOverpay({ debt: res.debt, surplus: res.surplus, amount: res.amount });
      return;
    }
    if (res.field === "phone") setPhoneError(res.error);
    else setError(res.error);
    toast(res.error, "error");
  }

  const title = isDebt ? "Nasiya qo'shish" : "To'lov qilish";

  if (overpay) {
    return (
      <Modal title="To'lov qarzdan oshyapti" onClose={() => (busy ? undefined : setOverpay(null))}>
        <p className="mb-1 text-slate-600">
          Qarz: <b>{fmt(overpay.debt)}</b> so'm, to'lov: <b>{fmt(overpay.amount)}</b> so'm.
        </p>
        <p className="mb-5 text-slate-600">
          Ortiqcha <b className="text-emerald-600">{fmt(overpay.surplus)}</b> so'mni haqdor (+) qilaylikmi?
        </p>
        <div className="grid gap-3">
          <Button loading={busy} onClick={() => submit("surplus")}>
            Ha, haqdor qil
          </Button>
          {overpay.debt > 0 && (
            <Button tone="ghost" disabled={busy} onClick={() => submit("cap")}>
              Yo'q, faqat qarzni yop ({fmt(overpay.debt)})
            </Button>
          )}
          <Button tone="soft" disabled={busy} onClick={() => setOverpay(null)}>
            Orqaga
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={title} onClose={busy ? () => {} : onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {/* ---- Mijoz ---- */}
        <div className="mb-4">
          <span className="mb-1.5 block text-sm font-medium text-slate-600">Mijoz</span>

          {picked ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-900">{picked.name}</div>
                  <div className="text-xs text-slate-500">{picked.phone || "Telefon kiritilmagan"}</div>
                </div>
                {!fixedCustomer && (
                  <button
                    type="button"
                    onClick={() => {
                      setPicked(null);
                      setFixPhone("");
                      setPhoneError("");
                    }}
                    aria-label="Mijozni almashtirish"
                    className="-m-1.5 rounded-full p-2 text-slate-400 hover:bg-white"
                  >
                    <X size={18} />
                  </button>
                )}
              </div>
              <div className="mt-2 border-t border-emerald-200/70 pt-2 text-sm">
                <DebtLine balance={picked.balance} />
              </div>
            </div>
          ) : mode === "search" ? (
            <div>
              <div className="relative">
                <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  className={inputCls + " pl-10"}
                  placeholder="Mijoz ismi yoki raqami..."
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  autoFocus
                  autoComplete="off"
                />
              </div>
              {q.trim() && (
                <div className="mt-2 overflow-hidden rounded-2xl border border-slate-200">
                  {results.map((c) => (
                    // Oddiy <button> + onClick: telefon va noutbukda bir xil ishlaydi
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setPicked(c)}
                      className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 text-left last:border-0 active:bg-slate-50 sm:hover:bg-slate-50"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-slate-900">{c.name}</span>
                        <span className="block text-xs text-slate-400">{c.phone || "Telefon yo'q"}</span>
                      </span>
                      <span
                        className={`tabular shrink-0 text-sm font-semibold ${c.balance < 0 ? "text-rose-600" : c.balance > 0 ? "text-emerald-600" : "text-slate-300"}`}
                      >
                        {c.balance < 0 ? "−" + fmt(-c.balance) : c.balance > 0 ? "+" + fmt(c.balance) : "0"}
                      </span>
                    </button>
                  ))}
                  {searching && results.length === 0 && <div className="px-4 py-3 text-sm text-slate-400">Qidirilmoqda…</div>}
                  {!searching && results.length === 0 && <div className="px-4 py-3 text-sm text-slate-400">Mijoz topilmadi</div>}
                  {!exactExists && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("new");
                        setNewName(q.trim());
                      }}
                      className="flex w-full items-center gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 text-left text-sm font-semibold text-emerald-700"
                    >
                      <Plus size={16} />
                      «{q.trim()}» — yangi mijoz qo'shish
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
              <input className={inputCls} placeholder="Ism" value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus />
              {results.some((r) => r.name.toLowerCase().includes(newName.trim().toLowerCase())) && newName.trim() && (
                <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Shu nomga o'xshash mijoz bor: {results.slice(0, 3).map((r) => r.name).join(", ")}
                </p>
              )}
              <div ref={phoneRef}>
                <PhoneInput value={newPhone} onChange={setNewPhone} />
                {phoneError && mode === "new" && <p className="mt-1 text-xs font-medium text-rose-600">{phoneError}</p>}
                <p className="mt-1 text-xs text-slate-400">Telefon raqami majburiy: xabarnoma shu raqamga boradi.</p>
              </div>
              <button type="button" onClick={() => setMode("search")} className="text-sm font-medium text-slate-500 underline">
                Mavjud mijozni qidirish
              </button>
            </div>
          )}
        </div>

        {/* ---- Telefon yo'q mavjud mijoz ---- */}
        {needsPhoneFix && (
          <div ref={phoneRef} className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 p-3">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-900">
              <Phone size={16} /> Bu mijozning raqami yo'q
            </div>
            <p className="mb-2 text-xs text-amber-800">Davom etish uchun telefon raqamini kiriting. U mijoz kartasiga saqlanadi.</p>
            <PhoneInput value={fixPhone} onChange={setFixPhone} />
            {phoneError && <p className="mt-1 text-xs font-medium text-rose-600">{phoneError}</p>}
          </div>
        )}

        <Field label={isDebt ? "Nasiya summasi" : "To'lov summasi"}>
          <AmountInput value={amount} onChange={setAmount} />
        </Field>

        <Field label="Izoh">
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="ixtiyoriy" maxLength={200} />
        </Field>

        <label className="mb-4 flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 px-4 py-3">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="mt-0.5 size-5 accent-emerald-600" />
          <span className="text-sm">
            <span className="flex items-center gap-1.5 font-medium text-slate-800">
              <MessageCircle size={15} /> Mijozga xabar yuborilsin
            </span>
            <span className="block text-xs text-slate-500">
              {picked?.tg ? "Telegram bot orqali (bepul)" : "SMS orqali. Mijoz Telegram botga ulansa, xabar botga boradi"}
            </span>
          </span>
        </label>

        {error && <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">{error}</p>}

        <Button type="submit" tone={isDebt ? "danger" : "primary"} loading={busy} className="w-full">
          Saqlash
        </Button>
      </form>
    </Modal>
  );
}
