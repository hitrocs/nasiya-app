import "server-only";
import { env } from "@/lib/env";

export type TranscribeResult = { ok: true; text: string; via: string } | { ok: false; error: string };

type Attempt = { ok: true; text: string } | { ok: false; status: number; message: string };

// Bitta urinish usuli: qaysi model, til qanday beriladi, ismlar kalit so'z sifatida beriladimi
interface Plan {
  model: string;
  lang: "languages" | "language" | "none";
  keywords: boolean;
}

function buildPrompt(names: string[]): string {
  // Whisper prompti qisqa bo'lishi kerak (taxminan 200 token)
  const list = names.slice(0, 30).join(", ");
  return (
    "Bu gap o'zbek tilida (lotin yozuvi). Do'kon nasiya daftari. " +
    "Masalan: Muhammadaziz ishchiga o'ttiz ming so'm yoz, non oldi. Ismoil ishchi ellik ming so'm to'ladi. " +
    "Ikki yuz ellik ming so'm nasiya. To'lov qildi. " +
    (list ? `Mijozlar: ${list}.` : "")
  );
}

async function callOnce(audio: Blob, filename: string, plan: Plan, names: string[], key: string): Promise<Attempt> {
  const form = new FormData();
  form.append("file", audio, filename);
  form.append("model", plan.model);
  form.append("response_format", "json");
  form.append("prompt", buildPrompt(names));
  if (plan.lang === "languages") form.append("languages[]", "uz");
  if (plan.lang === "language") form.append("language", "uz");
  if (plan.keywords) for (const n of names.slice(0, 80)) form.append("keywords[]", n);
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

// O'zbekchani yaxshi tushunadiganidan boshlab. Whisper "uz"ni til sifatida qabul qilmaydi,
// shuning uchun u faqat oxirgi zaxira va o'zbekcha prompt bilan ishlaydi.
function plans(): Plan[] {
  const preferred = env.transcribeModel();
  const list: Plan[] = [
    { model: "gpt-transcribe", lang: "languages", keywords: true },
    { model: "gpt-transcribe", lang: "languages", keywords: false },
    { model: "gpt-transcribe", lang: "language", keywords: false },
    { model: "gpt-4o-transcribe", lang: "language", keywords: false },
    { model: "gpt-4o-transcribe", lang: "none", keywords: false },
    { model: "gpt-4o-mini-transcribe", lang: "language", keywords: false },
    { model: "whisper-1", lang: "none", keywords: false },
  ];
  // OPENAI_TRANSCRIBE_MODEL berilgan bo'lsa, o'sha model birinchi
  return [...list.filter((p) => p.model === preferred), ...list.filter((p) => p.model !== preferred)];
}

// Ishlagan usulni eslab qolamiz, keyingi safar birdan o'shandan boshlanadi
let working: Plan | null = null;
const label = (p: Plan) => `${p.model}/${p.lang}${p.keywords ? "/kw" : ""}`;

/** Ovozni OpenAI orqali matnga aylantiradi. */
export async function transcribe(input: Blob, ext: string, names: string[]): Promise<TranscribeResult> {
  const key = env.openaiKey();
  if (!key) return { ok: false, error: "Ovozli kiritish hali ulanmagan (OPENAI_API_KEY qo'shilmagan)." };

  const mime = ext === "m4a" ? "audio/mp4" : ext === "ogg" ? "audio/ogg" : ext === "wav" ? "audio/wav" : ext === "mp3" ? "audio/mpeg" : "audio/webm";
  const audio = new Blob([await input.arrayBuffer()], { type: mime });
  const filename = `ovoz.${ext}`;

  const order = working ? [working, ...plans().filter((p) => label(p) !== label(working!))] : plans();
  const failedModels = new Set<string>();
  let last: Attempt | null = null;
  for (const plan of order) {
    if (failedModels.has(plan.model)) continue;
    const r = await callOnce(audio, filename, plan, names, key);
    if (r.ok) {
      if (working == null || label(working) !== label(plan)) console.log(`[voice] ishlagan usul: ${label(plan)}`);
      working = plan;
      if (!r.text) return { ok: false, error: "Hech narsa eshitilmadi, qaytadan ayting." };
      return { ok: true, text: r.text, via: label(plan) };
    }
    console.error(`[voice] ${label(plan)} status=${r.status} size=${audio.size} type=${mime}: ${r.message}`);
    last = r;
    if (working && label(working) === label(plan)) working = null;
    if (r.status === 401) return { ok: false, error: "OpenAI kaliti noto'g'ri yoki o'chirilgan." };
    if (r.status === 429) return { ok: false, error: "OpenAI hisobida pul tugagan yoki limit to'lgan." };
    if (r.status === 0 || r.status >= 500) return { ok: false, error: "Ovoz xizmatiga ulanib bo'lmadi. Qo'lda kiriting." };
    // Model umuman yo'q yoki ruxsat berilmagan bo'lsa, uning boshqa usullarini sinamaymiz
    if (r.status === 404 || r.status === 403 || /does not exist|not found|deprecated|decommission|no access/i.test(r.message)) failedModels.add(plan.model);
  }
  const msg = last && !last.ok ? last.message.slice(0, 160) : "";
  return { ok: false, error: `Ovoz xizmatida xatolik${last && !last.ok ? ` (${last.status})` : ""}: ${msg}` };
}
