import { requireUser } from "@/lib/auth";
import { listCustomers } from "@/lib/queries";
import { CustomersView } from "@/components/customers-view";

export default async function CustomersPage() {
  await requireUser();
  const customers = await listCustomers();
  return <CustomersView customers={customers} />;
}
