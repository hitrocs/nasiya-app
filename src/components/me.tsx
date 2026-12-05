"use client";

import { createContext, useContext } from "react";

export interface Me {
  login: string;
  name: string;
  role: "admin" | "staff";
}

const Ctx = createContext<Me | null>(null);
const SellersCtx = createContext<{ id: string; name: string }[]>([]);

export function MeProvider({
  me,
  sellers = [],
  children,
}: {
  me: Me;
  sellers?: { id: string; name: string }[];
  children: React.ReactNode;
}) {
  return (
    <Ctx.Provider value={me}>
      <SellersCtx.Provider value={sellers}>{children}</SellersCtx.Provider>
    </Ctx.Provider>
  );
}

// Faol sotuvchilar (nasiya/to'lovni kim berganini tanlash uchun)
export function useSellers() {
  return useContext(SellersCtx);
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
