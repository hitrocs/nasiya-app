import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { Shell } from "@/components/shell";
import { MeProvider } from "@/components/me";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const me = { login: u.login, name: u.name, role: u.role };
  return (
    <MeProvider me={me}>
      <Shell shop={env.shopName()} me={me}>
        {children}
      </Shell>
    </MeProvider>
  );
}
