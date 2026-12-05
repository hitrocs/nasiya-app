"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, LogOut, Settings, Users, Wallet } from "lucide-react";
import { logout } from "@/app/actions/auth";
import { BrandLogo, ZebraStripes } from "@/components/brand";
import type { Me } from "@/components/me";

const NAV = [
  { href: "/", label: "Bosh sahifa", icon: Home },
  { href: "/customers", label: "Mijozlar", icon: Users },
  { href: "/kassa", label: "Kassa", icon: Wallet },
];
// Telefonda pastki menyu: Bosh sahifa o'rtada
const NAV_MOBILE = [NAV[1], NAV[0], NAV[2]];

function active(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
}

const roleLabel = (r: Me["role"]) => (r === "admin" ? "Admin" : "Xodim");

export function Shell({ shop, me, children }: { shop: string; me: Me; children: React.ReactNode }) {
  const path = usePathname();
  const admin = me.role === "admin";
  return (
    <div className="min-h-dvh lg:flex">
      {/* Noutbuk: chap panel */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-line bg-white lg:flex">
        <ZebraStripes className="h-2" />
        <div className="mb-6 px-5 pt-6">
          <BrandLogo className="h-8" />
          {shop !== "BESHCHINOR" && <div className="mt-2 text-xs font-medium text-ink-faint">{shop}</div>}
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-semibold transition ${
                active(path, href) ? "bg-brand-50 text-brand" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              {active(path, href) && <span className="absolute inset-y-2 left-0 w-1 rounded-full bg-accent" />}
              <Icon size={20} /> {label}
            </Link>
          ))}
        </nav>
        <div className="px-3 pb-5">
          {admin && (
            <Link
              href="/sozlamalar"
              className={`mb-1 flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-semibold ${
                active(path, "/sozlamalar") ? "bg-brand-50 text-brand" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Settings size={20} /> Sozlamalar
            </Link>
          )}
          <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2.5">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{me.name}</div>
              <div className="text-xs text-ink-faint">{roleLabel(me.role)}</div>
            </div>
            <form action={logout}>
              <button aria-label="Chiqish" title="Chiqish" className="rounded-full p-2 text-slate-500 hover:bg-slate-100">
                <LogOut size={18} />
              </button>
            </form>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Telefon: yuqori panel */}
        <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur lg:hidden">
          <ZebraStripes className="h-1" />
          <div className="flex items-center justify-between px-4 py-2">
            <BrandLogo className="h-7" />
            <div className="flex items-center">
              <span className="mr-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand">{me.name}</span>
              {admin && (
                <Link href="/sozlamalar" aria-label="Sozlamalar" className="rounded-full p-2.5 text-slate-500 active:bg-slate-100">
                  <Settings size={20} />
                </Link>
              )}
              <form action={logout}>
                <button aria-label="Chiqish" className="rounded-full p-2.5 text-slate-500 active:bg-slate-100">
                  <LogOut size={20} />
                </button>
              </form>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-3xl px-4 pb-28 pt-5 lg:px-8 lg:pb-10 lg:pt-8">{children}</main>

        {/* Telefon: pastki tab */}
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-md">
            {NAV_MOBILE.map(({ href, label, icon: Icon }) => {
              const on = active(path, href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`relative flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold ${on ? "text-brand" : "text-slate-400"}`}
                >
                  {on && <span className="absolute inset-x-6 top-0 h-0.5 rounded-full bg-accent" />}
                  <Icon size={22} strokeWidth={on ? 2.4 : 2} />
                  {label}
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
