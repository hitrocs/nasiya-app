import { requireSession } from "@/lib/auth";
import { listPartners } from "@/lib/queries";
import { PartnersList } from "@/components/partners-client";

export default async function PartnersPage() {
  await requireSession();
  return <PartnersList partners={await listPartners()} />;
}
