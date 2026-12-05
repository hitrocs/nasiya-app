import { requireUser } from "@/lib/auth";
import { getDefaultCreditLimit, listCustomers } from "@/lib/queries";
import { CustomersView, type Sort } from "@/components/customers-view";

const SORTS: Sort[] = ["all", "debtors", "overdue", "trusted", "black", "most", "least", "nophone"];

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  await requireUser();
  const [{ f }, customers, defaultLimit] = await Promise.all([searchParams, listCustomers(), getDefaultCreditLimit().catch(() => null)]);
  const initial = SORTS.includes(f as Sort) ? (f as Sort) : "all";
  return <CustomersView customers={customers} initialSort={initial} defaultLimit={defaultLimit} />;
}
