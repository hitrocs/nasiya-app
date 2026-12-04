import { requireSession } from "@/lib/auth";
import { listCustomers } from "@/lib/queries";
import { CustomersView } from "@/components/customers-view";

export default async function CustomersPage() {
  await requireSession();
  const customers = await listCustomers();
  return <CustomersView customers={customers} />;
}
