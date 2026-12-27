"use client";

import { useEffect, useRef, useState } from "react";
import { MessageCircle, Phone, Plus, Search, X } from "lucide-react";
import { searchCustomersAction } from "@/app/actions/customers";
import { saveCustomerTxn, type SaveTxnResult } from "@/app/actions/txns";
import { Button, Field, AmountInput, Modal, PhoneInput, inputCls } from "@/components/ui";
import { useToast } from "@/components/toast";
import { useMe, useSellers } from "@/components/me";
import { StatusBadge } from "@/components/status-badge";
import { STATUS, debtGate, type StatusKey } from "@/lib/status";
import { fmt, isValidPhone, parseAmount } from "@/lib/format";
import { newId } from "@/lib/id";
import type { CustomerLite } from "@/lib/types";
import { VoiceButton } from "@/components/voice-button";
import type { VoiceResult } from "@/app/actions/voice";

type Mode = "search" | "new";

function DebtLine({ balance }: { balance: number }) {
  if (balance < 0)
    return (
      <span>
        Mavjud qarzi: <b className="text-debt-600">−{fmt(-balance)} so'm</b>
      </span>
    );
  if (balance > 0)
    return (
      <span>
        Mavjud qarzi: <b className="text-brand-600">+{fmt(balance)} so'm</b>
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [overpay, setOverpay] = useState<{ debt: number; surplus: number; amount: number } | null>(null);
  const [sms, setSms] = useState(true);
  const [statusWarn, setStatusWarn] = useState<{ status: StatusKey; strong: boolean; ageDays: number | null; note: string | null } | null>(null);
  const statusOk = useRef(false);
  // Boshqa mijoz tanlansa, avvalgi status tasdig'i bekor
  const pickedId = picked?.id;
  useEffect(() => {
    statusOk.current = false;
  }, [pickedId]);
  const me = useMe();
  const sellers = useSellers();
  const [sellerId, setSellerId] = useState("");
  const [sellerError, setSellerError] = useState("");
  const sellerRef = useRef<HTMLDivElement>(null);
  const [limitWarn, setLimitWarn] = useState<{ limit: number; currentDebt: number; debtAfter: number } | null>(null);

  // Ovozli kiritish: eshitilgan gap, bir nechta o'xshash mijoz, ogohlantirishlar
  const [voice, setVoice] = useState<{ text: string; guessed: boolean; mismatch: boolean } | null>(null);
  const [voiceChoices, setVoiceChoices] = useState<CustomerLite[]>([]);

  function applyVoice(r: Extract<VoiceResult, { ok: true }>) {
    setError("");
    setVoice({ text: r.text, guessed: r.amountGuessed && r.amount > 0, mismatch: !!r.type && r.type !== type });
    if (!fixedCustomer) {
      setMode("search");
      setFixPhone("");
      setPhoneError("");
      if (r.auto) {
        setPicked(r.auto);
        setVoiceChoices([]);
      } else {
        setPicked(null);
        setVoiceChoices(r.choices);
        setQ(r.choices.length ? "" : r.nameGuess);
      }
    }
    if (r.amount > 0) setAmount(String(r.amount));
    if (r.note) setNote((prev) => prev || r.note);
  }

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

  async function submit(overpayChoice?: "surplus" | "cap", limitOk?: boolean) {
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
    if (sellers.length && !sellers.some((s) => s.id === sellerId)) {
      setSellerError("Kim tomonidan berilayotganini tanlang");
      sellerRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }

    setBusy(true);
    let res: SaveTxnResult;
    try {
      res = await saveCustomerTxn({
        txnId: txnId.current,
        type,
        amount: amt,
        note: note.trim(),
        sms,
        sellerId: sellerId || undefined,
        overpay: overpayChoice,
        limitOk,
        statusOk: statusOk.current || undefined,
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
    if ("needsStatusConfirm" in res) {
      setStatusWarn({ status: res.status, strong: res.strong, ageDays: res.ageDays, note: res.note });
      return;
    }
    if ("needsLimitConfirm" in res) {
      setLimitWarn({ limit: res.limit, currentDebt: res.currentDebt, debtAfter: res.debtAfter });
      return;
    }
    if ("needsOverpayChoice" in res) {
      setOverpay({ debt: res.debt, surplus: res.surplus, amount: res.amount });
      return;
    }
    if (res.field === "seller") setSellerError(res.error);
    else if (res.field === "phone") setPhoneError(res.error);
    else setError(res.error);
    toast(res.error, "error");
  }

  const title = isDebt ? "Nasiya qo'shish" : "To'lov qilish";

  if (statusWarn) {
    const m = STATUS[statusWarn.status];
    return (
      <Modal title={statusWarn.strong ? "Diqqat: xavfli mijoz" : "Ogohlantirish"} onClose={() => (busy ? undefined : setStatusWarn(null))}>
        <div className={`mb-4 rounded-2xl border p-4 text-sm ${statusWarn.strong ? "border-debt-200 bg-debt-50 text-debt-900" : "border-accent-200 bg-accent-50 text-accent-900"}`}>
          <div className="mb-2">
            <StatusBadge status={statusWarn.status} days={statusWarn.ageDays} size="md" />
          </div>
          {statusWarn.ageDays != null && (statusWarn.status === "kechiktiradi" || statusWarn.status === "xavfli") ? (
            <p>
              Bu mijoz <b>{statusWarn.ageDays} kundan</b> beri qarzini to'lamagan.
            </p>
          ) : (
            <p>{m.hint}</p>
          )}
          {statusWarn.note && <p className="mt-1">Izoh: {statusWarn.note}</p>}
        </div>
        <p className="mb-5 text-sm text-slate-600">Baribir nasiya yozilsinmi? Bu kunlik hisobotda alohida ko'rsatiladi.</p>
        <div className="grid gap-3">
          <Button
            tone="danger"
            loading={busy}
            onClick={() => {
              statusOk.current = true;
              setStatusWarn(null);
              void submit();
            }}
          >
            Ha, baribir yozish
          </Button>
          <Button tone="soft" disabled={busy} onClick={() => setStatusWarn(null)}>
            Bekor qilish
          </Button>
        </div>
      </Modal>
    );
  }

  if (limitWarn) {
    return (
      <Modal title="Nasiya limiti oshyapti" onClose={() => (busy ? undefined : setLimitWarn(null))}>
        <div className="mb-4 rounded-2xl border border-debt-200 bg-debt-50 p-4 text-sm text-debt-900">
          <div className="flex justify-between">
            <span>Limit</span>
            <b className="tabular">{fmt(limitWarn.limit)} so'm</b>
          </div>
          <div className="flex justify-between">
            <span>Hozirgi qarz</span>
            <b className="tabular">{fmt(limitWarn.currentDebt)} so'm</b>
          </div>
          <div className="mt-1 flex justify-between border-t border-debt-200 pt-1">
            <span>Yozilgandan keyin</span>
            <b className="tabular text-debt-700">{fmt(limitWarn.debtAfter)} so'm</b>
          </div>
        </div>
        <p className="mb-5 text-sm text-slate-600">Baribir yozilsinmi? Bu nasiya kunlik hisobotda "limitdan oshgan" deb ko'rsatiladi.</p>
        <div className="grid gap-3">
          <Button tone="danger" loading={busy} onClick={() => submit(undefined, true)}>
            Ha, baribir yozish
          </Button>
          <Button tone="soft" disabled={busy} onClick={() => setLimitWarn(null)}>
            Bekor qilish
          </Button>
        </div>
      </Modal>
    );
  }

  if (overpay) {
    return (
      <Modal title="To'lov qarzdan oshyapti" onClose={() => (busy ? undefined : setOverpay(null))}>
        <p className="mb-1 text-slate-600">
          Qarz: <b>{fmt(overpay.debt)}</b> so'm, to'lov: <b>{fmt(overpay.amount)}</b> so'm.
        </p>
        <p className="mb-5 text-slate-600">
          Ortiqcha <b className="text-brand-600">{fmt(overpay.surplus)}</b> so'mni haqdor (+) qilaylikmi?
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
        {/* ---- Ovoz bilan to'ldirish ---- */}
        <div className="mb-4">
          <VoiceButton onResult={applyVoice} onError={(m) => toast(m, "error")} />
          {voice && (
            <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
              Eshitildi: «{voice.text}»
              {voice.mismatch && (
                <p className="mt-1 font-semibold text-accent-800">
                  Gapda {isDebt ? "to'lov" : "nasiya"} deyildi, lekin bu {isDebt ? "Nasiya" : "To'lov"} oynasi. Tekshiring.
                </p>
              )}
            </div>
          )}
        </div>

        {/* ---- Mijoz ---- */}
        <div className="mb-4">
          <span className="mb-1.5 block text-sm font-medium text-slate-600">Mijoz</span>

          {picked ? (
            <div className="rounded-2xl border border-brand-200 bg-brand-50/70 px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-900">{picked.name}</div>
                  <div className="text-xs text-slate-500">{picked.phone || "Telefon kiritilmagan"}</div>
                  {picked.status && picked.status !== "oddiy" && (
                    <div className="mt-1">
                      <StatusBadge status={picked.status} />
                    </div>
                  )}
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
              <div className="mt-2 border-t border-brand-200/70 pt-2 text-sm">
                <DebtLine balance={picked.balance} />
              </div>
              {isDebt && picked.status && debtGate(picked.status, me.role) === "block" && (
                <div className="mt-2 rounded-xl bg-debt-600 px-3 py-2 text-sm font-semibold text-white">
                  {picked.status === "mashennik" ? "Mashennik: bu mijozga nasiya berilmaydi" : "Bu mijozga nasiya berish to'xtatilgan"}
                </div>
              )}
            </div>
          ) : mode === "search" && voiceChoices.length > 0 ? (
            <div>
              <p className="mb-2 text-sm font-semibold text-slate-800">Qaysi biri?</p>
              <div className="overflow-hidden rounded-2xl border border-accent-200">
                {voiceChoices.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setPicked(c);
                      setVoiceChoices([]);
                    }}
                    className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 text-left last:border-0 active:bg-slate-50 sm:hover:bg-slate-50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-slate-900">{c.name}</span>
                      <span className="block text-xs text-slate-400">{c.phone || "Telefon yo'q"}</span>
                    </span>
                    <span
                      className={`tabular shrink-0 text-sm font-semibold ${c.balance < 0 ? "text-debt-600" : c.balance > 0 ? "text-brand-600" : "text-slate-300"}`}
                    >
                      {c.balance < 0 ? "−" + fmt(-c.balance) : c.balance > 0 ? "+" + fmt(c.balance) : "0"}
                    </span>
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setVoiceChoices([])} className="mt-2 text-sm font-medium text-slate-500 underline">
                Boshqa mijozni qidirish
              </button>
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
                        className={`tabular shrink-0 text-sm font-semibold ${c.balance < 0 ? "text-debt-600" : c.balance > 0 ? "text-brand-600" : "text-slate-300"}`}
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
                      className="flex w-full items-center gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3 text-left text-sm font-semibold text-brand-700"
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
                <p className="rounded-xl bg-accent-50 px-3 py-2 text-xs text-accent-800">
                  Shu nomga o'xshash mijoz bor: {results.slice(0, 3).map((r) => r.name).join(", ")}
                </p>
              )}
              <div ref={phoneRef}>
                <PhoneInput value={newPhone} onChange={setNewPhone} />
                {phoneError && mode === "new" && <p className="mt-1 text-xs font-medium text-debt-600">{phoneError}</p>}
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
          <div ref={phoneRef} className="mb-4 rounded-2xl border border-accent-300 bg-accent-50 p-3">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-accent-900">
              <Phone size={16} /> Bu mijozning raqami yo'q
            </div>
            <p className="mb-2 text-xs text-accent-800">Davom etish uchun telefon raqamini kiriting. U mijoz kartasiga saqlanadi.</p>
            <PhoneInput value={fixPhone} onChange={setFixPhone} />
            {phoneError && <p className="mt-1 text-xs font-medium text-debt-600">{phoneError}</p>}
          </div>
        )}

        {sellers.length > 0 && (
          <div ref={sellerRef} className="mb-4">
            <span className="mb-1.5 block text-sm font-medium text-slate-600">
              {isDebt ? "Kim tomonidan berilyapti?" : "Kim qabul qilyapti?"}
            </span>
            {sellers.length <= 6 ? (
              <div className="grid grid-cols-2 gap-2">
                {sellers.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSellerId(s.id);
                      setSellerError("");
                    }}
                    className={`min-h-11 truncate rounded-xl border px-3 text-sm font-semibold transition ${
                      sellerId === s.id ? "border-brand bg-brand text-white shadow-sm" : "border-slate-200 bg-white text-slate-700 active:bg-slate-50"
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            ) : (
              <select
                className={inputCls}
                value={sellerId}
                onChange={(e) => {
                  setSellerId(e.target.value);
                  setSellerError("");
                }}
              >
                <option value="">Tanlang…</option>
                {sellers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
            {sellerError && <span className="mt-1 block text-xs font-medium text-debt-600">{sellerError}</span>}
          </div>
        )}

        <Field label={isDebt ? "Nasiya summasi" : "To'lov summasi"}>
          <AmountInput value={amount} onChange={setAmount} />
          {voice?.guessed && <span className="mt-1 block text-xs font-medium text-accent-800">«Ming» eshitilmadi, summani tekshiring.</span>}
        </Field>

        <Field label="Izoh">
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="ixtiyoriy" maxLength={200} />
        </Field>

        {picked?.tg ? (
          <p className="mb-4 flex items-center gap-1.5 rounded-xl bg-brand-50 px-3 py-2 text-xs text-brand-800">
            <MessageCircle size={14} className="shrink-0" />
            Mijoz Telegram botga ulangan: xabar botga boradi (bepul)
          </p>
        ) : (
          <label className="mb-4 flex cursor-pointer items-center gap-3 rounded-2xl border border-slate-200 px-4 py-3">
            <input type="checkbox" checked={sms} onChange={(e) => setSms(e.target.checked)} className="size-5 accent-brand-600" />
            <span className="flex items-center gap-1.5 text-sm font-medium text-slate-800">
              <MessageCircle size={15} /> Mijozga SMS orqali xabar yuborilsin
            </span>
          </label>
        )}

        {error && <p className="mb-3 rounded-xl bg-debt-50 px-3 py-2 text-sm font-medium text-debt-700">{error}</p>}

        <Button type="submit" tone={isDebt ? "danger" : "primary"} loading={busy} className="w-full">
          Saqlash
        </Button>
      </form>
    </Modal>
  );
}
