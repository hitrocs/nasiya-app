"use client";

import { useState } from "react";
import { HandCoins, Pencil, Plus, ShieldCheck, ShoppingBag, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { deleteCustomer, setCustomerStatus } from "@/app/actions/customers";
import { StatusBadge } from "@/components/status-badge";
import { MANUAL_STATUSES, STATUS, type ManualStatus, type StatusKey } from "@/lib/status";
import { deleteCustomerTxn } from "@/app/actions/txns";
import { CustomerFormDialog } from "@/components/customer-form-dialog";
import { TxnDialog } from "@/components/txn-dialog";
import { Button, ConfirmDialog, Empty, Modal, inputCls } from "@/components/ui";
import { useToast } from "@/components/toast";
import { useCanDelete, useMe } from "@/components/me";
import { fmt, fmtDate, fmtTime, isValidPhone } from "@/lib/format";
import type { CustomerLite, CustomerTxn } from "@/lib/types";

export function CustomerActions({
  customer,
  note,
  creditLimit = null,
  statusInfo,
}: {
  customer: CustomerLite;
  note: string | null;
  creditLimit?: number | null;
  statusInfo?: { override: string | null; note: string | null; auto: StatusKey };
}) {
  const [dialog, setDialog] = useState<"edit" | "delete" | "status" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const me = useMe();
  const router = useRouter();
  const toast = useToast();

  async function removeCustomer() {
    setDeleting(true);
    try {
      const r = await deleteCustomer(customer.id);
      if (r.ok) {
        toast(r.message, "success");
        router.replace("/customers");
      } else {
        toast(r.error, "error");
        setDeleting(false);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Xatolik", "error");
      setDeleting(false);
    }
  }
  const phoneOnly = me.role !== "admin";
  const canEdit = !phoneOnly || !isValidPhone(customer.phone);
  return (
    <>
      <div className="flex items-center gap-1">
        {statusInfo && (
          <button type="button" onClick={() => setDialog("status")} aria-label="Statusni o'zgartirish" title="Status" className={iconBtn}>
            <ShieldCheck size={19} />
          </button>
        )}
        {canEdit && (
          <button type="button" onClick={() => setDialog("edit")} aria-label="Tahrirlash" title="Tahrirlash" className={iconBtn}>
            <Pencil size={18} />
          </button>
        )}
        {me.role === "admin" && (
          <button
            type="button"
            onClick={() => setDialog("delete")}
            aria-label="Mijozni o'chirish"
            title="O'chirish"
            className={iconBtn + " hover:border-debt-200 hover:bg-debt-50 hover:text-debt-600"}
          >
            <Trash2 size={18} />
          </button>
        )}
      </div>
      {dialog === "status" && statusInfo && (
        <StatusDialog customerId={customer.id} info={statusInfo} onClose={() => setDialog(null)} />
      )}
      {dialog === "delete" && (
        <ConfirmDialog
          title="Mijozni o'chirish"
          message={
            customer.balance < 0
              ? `${customer.name}ning ${fmt(-customer.balance)} so'm qarzi bor. O'chirilsa, u ro'yxat va umumiy qarz hisobidan chiqadi, botdan uziladi. Davom etasizmi?`
              : `${customer.name} ro'yxatdan o'chirilsinmi? Tarixi bazada saqlanib qoladi.`
          }
          busy={deleting}
          onConfirm={removeCustomer}
          onClose={() => !deleting && setDialog(null)}
        />
      )}
      {dialog === "edit" && (
        <CustomerFormDialog
          existing={{ id: customer.id, name: customer.name, phone: customer.phone, note, creditLimit }}
          phoneOnly={phoneOnly}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}

const iconBtn = "press grid size-11 place-items-center rounded-full border border-line bg-white text-ink-soft hover:bg-slate-50";

// Nasiya / To'lov tugmalari: telefonda ekran pastida doim ko'rinadi, kompyuterda kartaning ichida
export function CustomerPayButtons({ customer }: { customer: CustomerLite }) {
  const [dialog, setDialog] = useState<"debt" | "pay" | null>(null);
  const btn = "press flex min-h-12 items-center justify-center gap-2 rounded-[var(--radius-control)] text-[15px] font-bold text-white shadow-md";
  return (
    <>
      <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-white/95 px-4 py-2.5 backdrop-blur lg:static lg:z-auto lg:mt-4 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
        <div className="mx-auto grid max-w-3xl grid-cols-2 gap-3">
          <button type="button" onClick={() => setDialog("debt")} className={`${btn} bg-debt-600 shadow-debt-600/25 hover:bg-debt-700`}>
            <Plus size={19} /> Nasiya yozish
          </button>
          <button type="button" onClick={() => setDialog("pay")} className={`${btn} bg-brand-600 shadow-brand-600/25 hover:bg-brand-700`}>
            <HandCoins size={19} /> To'lov qabul
          </button>
        </div>
      </div>
      {dialog && <TxnDialog type={dialog} fixedCustomer={customer} onClose={() => setDialog(null)} />}
    </>
  );
}

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
function dayTitle(iso: string) {
  const key = (d: Date) => fmtDate(d.toISOString());
  const k = fmtDate(iso);
  if (k === key(new Date())) return "Bugun";
  if (k === key(new Date(Date.now() - 86_400_000))) return "Kecha";
  const [dd, mm, yy] = k.split(".").map(Number);
  return `${dd}-${MONTHS[mm - 1]}${yy !== new Date().getFullYear() ? ` ${yy}` : ""}`;
}

// Tarix: kunlar bo'yicha, har amaldan keyingi qoldiq bilan
export function TxnHistory({ txns, balance = 0 }: { txns: CustomerTxn[]; balance?: number }) {
  const toast = useToast();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canDelete = useCanDelete();
  const me = useMe();

  async function remove() {
    if (!confirm) return;
    setBusy(true);
    try {
      const r = await deleteCustomerTxn(confirm);
      toast(r.message, r.ok ? "success" : "error");
      if (r.ok) setConfirm(null);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Xatolik", "error");
    } finally {
      setBusy(false);
    }
  }

  // Eng yangisidan orqaga: hozirgi balansdan boshlab har amaldan keyingi qoldiq
  let run = balance;
  const after = new Map<string, number>();
  for (const t of txns) {
    if (t.deleted) continue;
    after.set(t.id, run);
    run += t.type === "debt" ? t.amount : -t.amount;
  }
  const groups: [string, CustomerTxn[]][] = [];
  for (const t of txns) {
    const k = dayTitle(t.date);
    const last = groups[groups.length - 1];
    if (last && last[0] === k) last[1].push(t);
    else groups.push([k, [t]]);
  }

  if (txns.length === 0) return <Empty>Hali amal yo'q</Empty>;
  return (
    <>
      <div className="space-y-4">
        {groups.map(([day, items]) => (
          <div key={day}>
            <div className="mb-1.5 px-1 text-[13px] font-semibold text-ink-faint">{day}</div>
            <div className="card divide-y divide-line overflow-hidden">
              {items.map((t) => {
                const a = after.get(t.id);
                const debt = t.type === "debt";
                return (
                  <div key={t.id} className={`flex min-h-16 items-center gap-3 px-4 py-2.5 ${t.deleted ? "opacity-45" : ""}`}>
                    <span className={`grid size-10 shrink-0 place-items-center rounded-full ${debt ? "bg-debt-50 text-debt-700" : "bg-brand-50 text-brand-700"}`}>
                      {debt ? <ShoppingBag size={18} /> : <HandCoins size={18} />}
                    </span>
                    <div className={`min-w-0 flex-1 ${t.deleted ? "line-through" : ""}`}>
                      <div className="text-[15px] font-semibold text-ink">
                        {debt ? "Nasiya" : "To'lov"}
                        {t.deleted && <span className="font-normal text-ink-faint"> (o'chirilgan)</span>}
                      </div>
                      <div className="truncate text-[13px] text-ink-faint">
                        <span className="tabular">{fmtTime(t.date)}</span>
                        {t.note ? ` · ${t.note}` : ""}
                        {t.seller_name ? ` · ${t.seller_name}` : me.role === "admin" && t.created_by ? ` · ${t.created_by}` : ""}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className={`tabular text-[15px] font-bold ${t.deleted ? "line-through" : ""} ${debt ? "text-debt-600" : "text-brand-600"}`}>
                        {debt ? "−" : "+"}
                        {fmt(t.amount)}
                      </div>
                      {a != null && (
                        <div className="tabular text-xs text-ink-faint">
                          qoldiq {a < 0 ? "−" : a > 0 ? "+" : ""}
                          {fmt(Math.abs(a))}
                        </div>
                      )}
                    </div>
                    {!t.deleted && canDelete(t) && (
                      <button
                        type="button"
                        onClick={() => setConfirm(t.id)}
                        aria-label="Amalni o'chirish"
                        className="press -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-debt-50 hover:text-debt-600"
                      >
                        <Trash2 size={17} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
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

function StatusDialog({
  customerId,
  info,
  onClose,
}: {
  customerId: string;
  info: { override: string | null; note: string | null; auto: StatusKey };
  onClose: () => void;
}) {
  const toast = useToast();
  const [choice, setChoice] = useState<ManualStatus | "auto">((info.override as ManualStatus | null) ?? "auto");
  const [note, setNote] = useState(info.note ?? "");
  const [busy, setBusy] = useState(false);
  const needsNote = choice === "mashennik" || choice === "nasiya_yoq";

  async function save() {
    if (needsNote && !note.trim()) return toast("Sababini yozing", "error");
    setBusy(true);
    try {
      const r = await setCustomerStatus(customerId, { status: choice === "auto" ? null : choice, note: note.trim() || undefined });
      toast(r.ok ? r.message : r.error, r.ok ? "success" : "error");
      if (r.ok) onClose();
    } finally {
      setBusy(false);
    }
  }

  const options: { key: ManualStatus | "auto"; title: string; desc: string }[] = [
    { key: "auto", title: "Avtomatik", desc: `To'lov intizomiga qarab. Hozir: ${STATUS[info.auto].label}` },
    ...MANUAL_STATUSES.map((k) => ({
      key: k,
      title: STATUS[k].label,
      desc:
        k === "ishonchli"
          ? "Kechiksa ham ogohlantirish chiqmaydi"
          : k === "oddiy"
            ? "Ogohlantirishsiz, oddiy mijoz"
            : k === "nasiya_yoq"
              ? "Xodim nasiya bera olmaydi, admin tasdiq bilan beradi"
              : "Nasiya umuman berilmaydi (hatto admin ham)",
    })),
  ];

  return (
    <Modal title="Mijoz statusi" onClose={busy ? () => {} : onClose}>
      <div className="mb-4 grid gap-2">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            onClick={() => setChoice(o.key)}
            className={`press flex items-center justify-between gap-3 rounded-[var(--radius-card)] border px-4 py-3 text-left ${
              choice === o.key ? "border-brand bg-brand-50" : "border-slate-200 bg-white"
            }`}
          >
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{o.title}</span>
              <span className="block text-xs text-slate-500">{o.desc}</span>
            </span>
            {o.key !== "auto" ? <StatusBadge status={o.key} /> : <StatusBadge status={info.auto} />}
          </button>
        ))}
      </div>
      {choice !== "auto" && (
        <label className="mb-4 block">
          <span className="mb-1.5 block text-sm font-medium text-slate-600">Sabab {needsNote ? "(majburiy)" : "(ixtiyoriy)"}</span>
          <input
            className={inputCls}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder={needsNote ? "Masalan: 3 oydan beri to'lamaydi, telefonni olmaydi" : ""}
          />
        </label>
      )}
      <Button tone={needsNote ? "danger" : "primary"} loading={busy} onClick={save} className="w-full">
        Saqlash
      </Button>
    </Modal>
  );
}
