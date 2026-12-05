"use client";

import { createContext, useContext } from "react";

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

// O'chirish faqat admin uchun (ko'rinish uchun; haqiqiy tekshiruv serverda)
export function useCanDelete() {
  const me = useMe();
  return (row?: unknown) => (void row, me.role === "admin");
}
