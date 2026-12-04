import { requireSession } from "@/lib/auth";
import { env } from "@/lib/env";
import { Shell } from "@/components/shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  return <Shell shop={env.shopName()}>{children}</Shell>;
}
