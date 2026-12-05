import type { StatusKey } from "./status";

export interface CustomerRow {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  balance: number; // manfiy = nasiya, musbat = haqdor
  txn_count: number;
  last_txn: string | null;
  tg_chat_id: number | null;
  tg_notify: boolean;
  last_pay: string | null;
  first_txn: string | null;
  credit_limit: number | null; // bo'sh = umumiy limit
  pay_count: number;
  status_override: string | null; // admin qo'lda qo'ygan status
  status_note: string | null;
  code: number | null; // 6 xonali mijoz ID
}

export interface CustomerLite {
  id: string;
  name: string;
  phone: string | null;
  balance: number;
  tg: boolean;
  status?: StatusKey;
}

export interface CustomerTxn {
  id: string;
  customer_id: string;
  type: "debt" | "pay";
  amount: number;
  note: string | null;
  date: string;
  deleted: boolean;
  created_by?: string | null;
  created_at?: string | null;
  over_limit?: boolean;
  seller_name?: string | null;
  cust_status?: string | null;
}

export interface CashEntry {
  id: string;
  type: "in" | "out";
  amount: number;
  note: string | null;
  date: string;
  deleted: boolean;
  created_by?: string | null;
  created_at?: string | null;
  method?: string | null;
  category?: string | null;
}

export type NotifyOutcome = {
  channel: "telegram" | "sms" | "none";
  status: "sent" | "failed" | "skipped" | "off";
  detail?: string;
};

export type ActionResult<T = object> =
  | ({ ok: true; message: string; notify?: NotifyOutcome } & T)
  | { ok: false; error: string }
  | { ok: false; needsOverpayChoice: true; debt: number; surplus: number; amount: number };

export interface Seller {
  id: string;
  name: string;
  active: boolean;
}
