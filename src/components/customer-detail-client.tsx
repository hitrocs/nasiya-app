"use client";

import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { deleteCustomer } from "@/app/actions/customers";
import { deleteCustomerTxn } from "@/app/actions/txns";
import { CustomerFormDialog } from "@/components/customer-form-dialog";
import { TxnDialog } from "@/components/txn-dialog";
import { ConfirmDialog, Empty } from "@/components/ui";
import { useToast } from "@/components/toast";
import { useCanDelete, useMe } from "@/components/me";
import { fmt, fmtDate, fmtTime, isValidPhone } from "@/lib/format";
import type { CustomerLite, CustomerTxn } from "@/lib/types";

export function CustomerActions({
  customer,
  note,
  creditLimit = null,
}: {
  customer: CustomerLite;
  note: string | null;
  creditLimit?: number | null;
}) {
  const [dialog, setDialog] = useState<"debt" | "pay" | "edit" | "delete" | null>(null);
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
      <div className="-m-1 flex items-start">
        {me.role === "admin" && (
          <button
            type="button"
            onClick={() => setDialog("delete")}
            aria-label="Mijozni o'chirish"
            className="rounded-full p-2.5 text-slate-300 hover:bg-debt-50 hover:text-debt-600"
          >
            <Trash2 size={18} />
          </button>
        )}
        {canEdit && (
          <button
            type="button"
            onClick={() => setDialog("edit")}
            aria-label="Tahrirlash"
            className="rounded-full p-2.5 text-slate-400 hover:bg-slate-100"
          >
            <Pencil size={18} />
          </button>
        )}
      </div>
      <div className="col-span-full mt-4 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setDialog("debt")}
          className="min-h-12 rounded-xl bg-debt-600 font-semibold text-white shadow-sm shadow-debt-600/25 active:bg-debt-700"
        >
          + Qarz qo'shish
        </button>
        <button
          type="button"
          onClick={() => setDialog("pay")}
          className="min-h-12 rounded-xl bg-brand-600 font-semibold text-white shadow-sm shadow-brand-600/25 active:bg-brand-700"
        >
          To'lov qabul
        </button>
      </div>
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
      {(dialog === "debt" || dialog === "pay") && <TxnDialog type={dialog} fixedCustomer={customer} onClose={() => setDialog(null)} />}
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

export function TxnHistory({ txns }: { txns: CustomerTxn[] }) {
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
                {t.type === "debt" ? "Nasiya" : "To'lov"}
                {t.deleted && " (o'chirilgan)"}
              </div>
              <div className="truncate text-xs text-slate-400">
                {fmtDate(t.date)} {fmtTime(t.date)}
                {t.note ? ` · ${t.note}` : ""}
                {t.seller_name ? ` · ${t.seller_name}` : me.role === "admin" && t.created_by ? ` · ${t.created_by}` : ""}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <span className={`tabular font-bold ${t.deleted ? "line-through" : ""} ${t.type === "debt" ? "text-debt-600" : "text-brand-600"}`}>
                {t.type === "debt" ? "−" : "+"}
                {fmt(t.amount)}
              </span>
              {!t.deleted && canDelete(t) && (
                <button
                  type="button"
                  onClick={() => setConfirm(t.id)}
                  aria-label="Amalni o'chirish"
                  className="-mr-2 rounded-full p-2.5 text-slate-300 hover:bg-slate-100 hover:text-debt-500"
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
