"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, Home, LogOut, Settings, Users, Wallet } from "lucide-react";
import { logout } from "@/app/actions/auth";

const NAV = [
  { href: "/", label: "Bosh sahifa", icon: Home },
  { href: "/customers", label: "Mijozlar", icon: Users },
  { href: "/kassa", label: "Chiqimlar", icon: Wallet },
  { href: "/hamkorlar", label: "Hamkorlar", icon: Building2 },
];

function active(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
}

export function Shell({ shop, children }: { shop: string; children: React.ReactNode }) {
  const path = usePathname();
  return (
    <div className="min-h-dvh lg:flex">
      {/* Noutbuk: chap panel */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-slate-200 bg-white px-4 py-6 lg:flex">
        <div className="mb-8 flex items-center gap-3 px-2">
          <div className="grid size-10 place-items-center rounded-xl bg-emerald-600 text-lg font-bold text-white">{shop.slice(0, 1)}</div>
          <div className="font-bold leading-tight">{shop}</div>
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition ${
                active(path, href) ? "bg-emerald-50 text-emerald-700" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Icon size={20} /> {label}
            </Link>
          ))}
        </nav>
        <Link
          href="/sozlamalar"
          className={`mb-1 flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium ${
            active(path, "/sozlamalar") ? "bg-emerald-50 text-emerald-700" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          <Settings size={20} /> Sozlamalar
        </Link>
        <form action={logout}>
          <button className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium text-slate-500 hover:bg-slate-50">
            <LogOut size={20} /> Chiqish
          </button>
        </form>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Telefon: yuqori panel */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-2.5 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2.5">
            <div className="grid size-8 place-items-center rounded-lg bg-emerald-600 text-sm font-bold text-white">{shop.slice(0, 1)}</div>
            <span className="font-bold">{shop}</span>
          </div>
          <div className="flex items-center">
            <Link href="/sozlamalar" aria-label="Sozlamalar" className="rounded-full p-2.5 text-slate-500 active:bg-slate-100">
              <Settings size={20} />
            </Link>
            <form action={logout}>
              <button aria-label="Chiqish" className="rounded-full p-2.5 text-slate-500 active:bg-slate-100">
                <LogOut size={20} />
              </button>
            </form>
          </div>
        </header>

        <main className="mx-auto w-full max-w-3xl px-4 pb-28 pt-5 lg:px-8 lg:pb-10 lg:pt-8">{children}</main>

        {/* Telefon: pastki tab */}
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-md">
            {NAV.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium ${
                  active(path, href) ? "text-emerald-600" : "text-slate-400"
                }`}
              >
                <Icon size={22} strokeWidth={active(path, href) ? 2.4 : 2} />
                {label}
              </Link>
            ))}
          </div>
        </nav>
      </div>
    </div>
  );
}
