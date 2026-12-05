import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { Shell } from "@/components/shell";
import { MeProvider } from "@/components/me";
import { listSellers } from "@/lib/queries";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const me = { login: u.login, name: u.name, role: u.role };
  const sellers = (await listSellers().catch(() => [])).map((s) => ({ id: s.id, name: s.name }));
  return (
    <MeProvider me={me} sellers={sellers}>
      <Shell shop={env.shopName()} me={me}>
        {children}
      </Shell>
    </MeProvider>
  );
}
