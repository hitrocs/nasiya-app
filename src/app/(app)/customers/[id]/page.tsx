import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Phone, Send } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getCustomer, getCustomerTxns } from "@/lib/queries";
import { fmt, isValidPhone, signed } from "@/lib/format";
import { CustomerActions, TxnHistory } from "@/components/customer-detail-client";
import { Card } from "@/components/ui";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const [c, txns] = await Promise.all([getCustomer(id), getCustomerTxns(id)]);
  if (!c) notFound();

  const tone = c.balance < 0 ? "text-rose-600" : c.balance > 0 ? "text-emerald-600" : "text-slate-400";
  const label = c.balance < 0 ? "Nasiya (qarzdor)" : c.balance > 0 ? "Haqdor" : "Balans";

  return (
    <div>
      <Link href="/customers" className="mb-4 inline-flex items-center gap-1.5 py-1 text-sm font-medium text-slate-500">
        <ArrowLeft size={18} /> Orqaga
      </Link>

      <Card className="mb-5">
        <div className="grid grid-cols-[1fr_auto] items-start gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold">{c.name}</h1>
            {isValidPhone(c.phone) ? (
              <a href={`tel:${(c.phone ?? "").replace(/\s/g, "")}`} className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                <Phone size={14} /> {c.phone}
              </a>
            ) : (
              <div className="mt-1 text-sm font-medium text-amber-600">Telefon raqami kiritilmagan</div>
            )}
            {c.tg_chat_id && (
              <div className="mt-1 flex items-center gap-1.5 text-xs text-sky-600">
                <Send size={12} /> Telegram botga ulangan
              </div>
            )}
            {c.note && <div className="mt-1 text-sm text-slate-400">{c.note}</div>}
          </div>
          <CustomerActions
            customer={{ id: c.id, name: c.name, phone: c.phone, balance: c.balance, tg: c.tg_chat_id != null }}
            note={c.note}
          />
        </div>
        <div className="mt-4 border-t border-slate-100 pt-3">
          <span className="text-sm text-slate-500">{label}: </span>
          <span className={`tabular text-2xl font-bold ${tone}`}>{c.balance === 0 ? "0" : signed(c.balance)}</span>
          <span className="text-sm text-slate-400"> so'm</span>
        </div>
        <div className="mt-1 text-xs text-slate-400">Amallar soni: {fmt(c.txn_count)} ta</div>
      </Card>

      <h2 className="mb-2 font-semibold text-slate-700">Tarix</h2>
      <TxnHistory txns={txns} />
    </div>
  );
}
