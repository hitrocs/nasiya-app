export interface CustomerRow {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  balance: number; // manfiy = nasiya, musbat = haqdor
  txn_count: number;
  last_txn: string | null;
  tg_chat_id: number | null;
}

export interface CustomerLite {
  id: string;
  name: string;
  phone: string | null;
  balance: number;
  tg: boolean;
}

export interface CustomerTxn {
  id: string;
  customer_id: string;
  type: "debt" | "pay";
  amount: number;
  note: string | null;
  date: string;
  deleted: boolean;
}

export interface CashEntry {
  id: string;
  type: "in" | "out";
  amount: number;
  note: string | null;
  date: string;
  deleted: boolean;
}

export interface PartnerRow {
  id: string;
  name: string;
  phone: string | null;
  balance: number; // musbat = biz qarzdormiz
  txn_count: number;
}

export interface PartnerTxn {
  id: string;
  partner_id: string;
  type: "buy" | "pay";
  amount: number;
  note: string | null;
  date: string;
  deleted: boolean;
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
