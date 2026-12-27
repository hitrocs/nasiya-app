import "server-only";
import { listCustomers } from "@/lib/queries";
import { customerStatus } from "@/lib/status";
import { transcribe } from "@/lib/voice/transcribe";
import { decide, keywordNames, parseUtterance, rankCustomers } from "@/lib/voice/parse";
import type { CustomerLite } from "@/lib/types";

export interface Recognized {
  text: string; // eshitilgan yoki yozilgan gap
  amount: number;
  amountGuessed: boolean;
  type: "debt" | "pay" | null;
  note: string;
  auto: CustomerLite | null; // aniq topilgan mijoz
  choices: CustomerLite[]; // bir nechta o'xshash
}

export type RecognizeResult = ({ ok: true } & Recognized) | { ok: false; error: string };

/** Matndan summa, izoh va mijozni topadi (ovozsiz, bepul). */
export async function recognizeText(text: string): Promise<RecognizeResult> {
  const customers = await listCustomers();
  return { ok: true, ...match(text, customers) };
}

/** Ovozni matnga aylantirib, keyin mijozni topadi. */
export async function recognizeAudio(audio: Blob, ext: string, onHeard?: () => Promise<unknown>): Promise<RecognizeResult> {
  const customers = await listCustomers();
  const tr = await transcribe(audio, ext, keywordNames(customers.map((c) => c.name)));
  if (!tr.ok) return tr;
  if (onHeard) await onHeard().catch(() => null);
  return { ok: true, ...match(tr.text, customers) };
}

function match(text: string, customers: Awaited<ReturnType<typeof listCustomers>>): Recognized {
  const p = parseUtterance(text);
  const { auto, choices } = decide(rankCustomers(p.tokens, p.worker, customers));
  const lite = (c: (typeof customers)[number]): CustomerLite => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    balance: c.balance,
    tg: c.tg_chat_id != null,
    status: customerStatus(c),
  });
  return {
    text: p.text,
    amount: p.amount,
    amountGuessed: p.amountGuessed,
    type: p.type,
    note: p.note,
    auto: auto ? lite(auto) : null,
    choices: choices.map(lite),
  };
}
