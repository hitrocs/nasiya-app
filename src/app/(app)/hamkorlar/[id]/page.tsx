import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Phone } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { getPartner, getPartnerTxns } from "@/lib/queries";
import { fmt } from "@/lib/format";
import { PartnerActions, PartnerHistory } from "@/components/partners-client";
import { Card } from "@/components/ui";

export default async function PartnerPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSession();
  const { id } = await params;
  const [p, txns] = await Promise.all([getPartner(id), getPartnerTxns(id)]);
  if (!p) notFound();
  return (
    <div>
      <Link href="/hamkorlar" className="mb-4 inline-flex items-center gap-1.5 py-1 text-sm font-medium text-slate-500">
        <ArrowLeft size={18} /> Orqaga
      </Link>
      <Card className="mb-4">
        <h1 className="text-xl font-bold">{p.name}</h1>
        {p.phone && (
          <a href={`tel:${p.phone.replace(/\s/g, "")}`} className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
            <Phone size={14} /> {p.phone}
          </a>
        )}
        <div className="mt-3 border-t border-slate-100 pt-3">
          <span className="text-sm text-slate-500">Qarzim: </span>
          <span className={`tabular text-2xl font-bold ${p.balance > 0 ? "text-indigo-600" : "text-emerald-600"}`}>{fmt(p.balance)}</span>
          <span className="text-sm text-slate-400"> so'm</span>
        </div>
      </Card>
      <PartnerActions partnerId={p.id} />
      <h2 className="mb-2 font-semibold text-slate-700">Tarix</h2>
      <PartnerHistory txns={txns} />
    </div>
  );
}
