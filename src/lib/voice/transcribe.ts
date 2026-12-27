import "server-only";
import { env } from "@/lib/env";

// Do'kon so'zlari: model ismlar va summalarni to'g'riroq yozishi uchun kontekst
const PROMPT =
  "Do'kon nasiya daftari. Masalan: Muhammadaziz ishchiga o'ttiz ming so'm yoz, non oldi. Ismoil ishchi ellik ming so'm to'ladi.";

export type TranscribeResult = { ok: true; text: string } | { ok: false; error: string };

/** Ovozni OpenAI orqali matnga aylantiradi. Kalit yo'q bo'lsa yoki xato bo'lsa, tushunarli xabar qaytaradi. */
export async function transcribe(audio: Blob, filename: string): Promise<TranscribeResult> {
  const key = env.openaiKey();
  if (!key) return { ok: false, error: "Ovozli kiritish hali ulanmagan (OPENAI_API_KEY qo'shilmagan)." };
  const model = env.transcribeModel();
  const form = new FormData();
  form.append("file", audio, filename);
  form.append("model", model);
  form.append("response_format", "json");
  form.append("prompt", PROMPT);
  // whisper-1 tilni "language" bilan oladi; yangi modellar ham shu maydonni qabul qiladi
  form.append("language", "uz");
  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    return { ok: false, error: "Ovoz xizmatiga ulanib bo'lmadi. Qo'lda kiriting." };
  }
  if (!res.ok) {
    if (res.status === 401) return { ok: false, error: "OpenAI kaliti noto'g'ri yoki o'chirilgan." };
    if (res.status === 429) return { ok: false, error: "OpenAI hisobida pul tugagan yoki limit to'lgan." };
    return { ok: false, error: `Ovoz xizmatida xatolik (${res.status}). Qo'lda kiriting.` };
  }
  const data = (await res.json().catch(() => null)) as { text?: string } | null;
  const text = (data?.text ?? "").trim();
  if (!text) return { ok: false, error: "Hech narsa eshitilmadi, qaytadan ayting." };
  return { ok: true, text };
}
