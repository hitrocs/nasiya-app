"use client";

import { createContext, useContext } from "react";
import { canStaffDelete } from "@/lib/permissions";

export interface Me {
  login: string;
  name: string;
  role: "admin" | "staff";
}

const Ctx = createContext<Me | null>(null);

export function MeProvider({ me, children }: { me: Me; children: React.ReactNode }) {
  return <Ctx.Provider value={me}>{children}</Ctx.Provider>;
}

export function useMe(): Me {
  const me = useContext(Ctx);
  if (!me) throw new Error("MeProvider topilmadi");
  return me;
}

// Ko'rinish uchun. Haqiqiy tekshiruv serverda.
export function useCanDelete() {
  const me = useMe();
  return (row: { created_by?: string | null; created_at?: string | null }) =>
    me.role === "admin" || canStaffDelete(me.login, row);
}
