"use server";

import { assertUser } from "@/lib/auth";
import { configStatus, env } from "@/lib/env";
import { listCustomers } from "@/lib/queries";
import { customerStatus } from "@/lib/status";
import { transcribe } from "@/lib/voice/transcribe";
import { decide, keywordNames, parseUtterance, rankCustomers } from "@/lib/voice/parse";
import type { CustomerLite } from "@/lib/types";

export type VoiceResult =
  | {
      ok: true;
      text: string; // eshitilgan gap
      amount: number;
      amountGuessed: boolean;
      type: "debt" | "pay" | null;
      note: string;
      auto: CustomerLite | null; // aniq topilgan mijoz
      choices: CustomerLite[]; // bir nechta o'xshash
      nameGuess: string; // hech kim topilmasa, qidiruvga yoziladi
    }
  | { ok: false; error: string };

const MAX_BYTES = 900_000; // ~15 soniya ovoz bundan ancha kichik
// Har server nusxasida taxminiy hisob (xarajat kutilmaganda o'smasin)
const usage = { day: "", count: 0 };
const perUser = new Map<string, number[]>();

export async function voiceReadyAction(): Promise<boolean> {
  await assertUser();
  return configStatus().voice;
}

export async function parseVoiceEntry(form: FormData): Promise<VoiceResult> {
  const user = await assertUser();
  if (!configStatus().voice) return { ok: false, error: "Ovozli kiritish hali ulanmagan. Admin Vercel'ga OPENAI_API_KEY qo'shishi kerak." };

  const file = form.get("audio");
  if (!(file instanceof Blob) || file.size < 1000) return { ok: false, error: "Ovoz juda qisqa, qaytadan ayting." };
  if (file.size > MAX_BYTES) return { ok: false, error: "Ovoz juda uzun. 15 soniyadan qisqa gapiring." };

  const today = new Date().toISOString().slice(0, 10);
  if (usage.day !== today) Object.assign(usage, { day: today, count: 0 });
  if (usage.count >= env.voiceDailyLimit()) return { ok: false, error: "Bugungi ovozli kiritish chegarasi tugadi. Qo'lda kiriting." };
  const now = Date.now();
  const recent = (perUser.get(user.id) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 12) return { ok: false, error: "Juda tez-tez. Bir daqiqadan keyin urinib ko'ring." };
  perUser.set(user.id, [...recent, now]);
  usage.count++;

  const type = (file as Blob & { type?: string }).type || "";
  const ext = type.includes("mp4") || type.includes("m4a") || type.includes("aac") ? "m4a" : type.includes("ogg") ? "ogg" : type.includes("wav") ? "wav" : "webm";
  const customers = await listCustomers();
  const tr = await transcribe(file, ext, keywordNames(customers.map((c) => c.name)));
  if (!tr.ok) return tr;

  const p = parseUtterance(tr.text);
  const ranked = rankCustomers(p.tokens, p.worker, customers);
  const { auto, choices } = decide(ranked);
  const lite = (c: (typeof customers)[number]): CustomerLite => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    balance: c.balance,
    tg: c.tg_chat_id != null,
    status: customerStatus(c),
  });
  return {
    ok: true,
    text: tr.text,
    amount: p.amount,
    amountGuessed: p.amountGuessed,
    type: p.type,
    note: p.note,
    auto: auto ? lite(auto) : null,
    choices: choices.map(lite),
    nameGuess: p.tokens.slice(0, 2).join(" "),
  };
}
