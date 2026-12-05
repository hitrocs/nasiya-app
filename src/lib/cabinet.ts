// Kabinet uchun sof hisob-kitoblar (brauzerda ham, testda ham ishlaydi).

export interface CabTxn {
  id: string;
  customerId: string;
  type: "debt" | "pay";
  amount: number;
  note: string | null;
  date: string;
}

export interface CabAccount {
  id: string;
  name: string;
  phone: string | null;
  balance: number; // manfiy = qarz
  txnCount: number;
  lastTxn: string | null;
}

// Har bir amaldan keyingi qoldiq. Amallar yangidan eskiga tartiblangan; joriy balansdan orqaga hisoblanadi.
export function withBalanceAfter(txns: CabTxn[], accounts: CabAccount[]): (CabTxn & { balanceAfter: number })[] {
  const bal = new Map(accounts.map((a) => [a.id, a.balance]));
  const sorted = [...txns].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return sorted.map((t) => {
    const after = bal.get(t.customerId) ?? 0;
    bal.set(t.customerId, after - (t.type === "debt" ? -t.amount : t.amount));
    return { ...t, balanceAfter: after };
  });
}

export function sumInRange(txns: CabTxn[], type: CabTxn["type"], from: Date, to: Date): number {
  const f = from.getTime();
  const e = to.getTime();
  return txns.reduce((s, t) => {
    const d = Date.parse(t.date);
    return t.type === type && d >= f && d < e ? s + t.amount : s;
  }, 0);
}
