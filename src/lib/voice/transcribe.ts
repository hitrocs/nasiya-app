import "server-only";
import { env } from "@/lib/env";

// Do'kon so'zlari: model ismlar va summalarni to'g'riroq yozishi uchun kontekst
const PROMPT =
  "Do'kon nasiya daftari. Masalan: Muhammadaziz ishchiga o'ttiz ming so'm yoz, non oldi. Ismoil ishchi ellik ming so'm to'ladi.";

export type TranscribeResult = { ok: true; text: string } | { ok: false; error: string };

type Attempt = { ok: true; text: string } | { ok: false; status: number; message: string };

async function callOnce(audio: Blob, filename: string, model: string, key: string, withLanguage: boolean): Promise<Attempt> {
  const form = new FormData();
  form.append("file", audio, filename);
  form.append("model", model);
  form.append("response_format", "json");
  form.append("prompt", PROMPT);
  if (withLanguage) form.append("language", "uz");
  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: AbortSignal.timeout(25_000),
    });
  } catch (e) {
    return { ok: false, status: 0, message: e instanceof Error ? e.message : "network" };
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return { ok: false, status: res.status, message: body?.error?.message ?? res.statusText };
  }
  const data = (await res.json().catch(() => null)) as { text?: string } | null;
  return { ok: true, text: (data?.text ?? "").trim() };
}

/** Ovozni OpenAI orqali matnga aylantiradi. Kalit yo'q bo'lsa yoki xato bo'lsa, tushunarli xabar qaytaradi. */
export async function transcribe(input: Blob, ext: string): Promise<TranscribeResult> {
  const key = env.openaiKey();
  if (!key) return { ok: false, error: "Ovozli kiritish hali ulanmagan (OPENAI_API_KEY qo'shilmagan)." };

  // Fayl turini toza qilib beramiz: "audio/webm;codecs=opus" -> "audio/webm"
  const mime = ext === "m4a" ? "audio/mp4" : ext === "ogg" ? "audio/ogg" : ext === "wav" ? "audio/wav" : "audio/webm";
  const audio = new Blob([await input.arrayBuffer()], { type: mime });
  const filename = `ovoz.${ext}`;

  // Sozlangan model, keyin zaxira modellar. 400/404 bo'lsa keyingisini sinaymiz.
  const models = [...new Set([env.transcribeModel(), "whisper-1", "gpt-transcribe", "gpt-4o-mini-transcribe"])];
  let last: Attempt | null = null;
  for (const model of models) {
    for (const withLanguage of [true, false]) {
      const r = await callOnce(audio, filename, model, key, withLanguage);
      if (r.ok) {
        if (!r.text) return { ok: false, error: "Hech narsa eshitilmadi, qaytadan ayting." };
        return { ok: true, text: r.text };
      }
      console.error(`[voice] ${model} lang=${withLanguage} status=${r.status} size=${audio.size} type=${mime}: ${r.message}`);
      last = r;
      if (r.status === 401) return { ok: false, error: "OpenAI kaliti noto'g'ri yoki o'chirilgan." };
      if (r.status === 429) return { ok: false, error: "OpenAI hisobida pul tugagan yoki limit to'lgan." };
      if (r.status === 0 || r.status >= 500) return { ok: false, error: "Ovoz xizmatiga ulanib bo'lmadi. Qo'lda kiriting." };
      // Til xatosi bo'lmasa, tilsiz qayta urinish foyda bermaydi
      if (withLanguage && !/language/i.test(r.message)) break;
    }
  }
  const msg = last && !last.ok ? last.message.slice(0, 160) : "";
  return { ok: false, error: `Ovoz xizmatida xatolik${last && !last.ok ? ` (${last.status})` : ""}: ${msg}` };
}
