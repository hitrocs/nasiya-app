"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { parseVoiceEntry, voiceReadyAction, type VoiceResult } from "@/app/actions/voice";

const MAX_SECONDS = 15;

function pickMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) {
    if (MediaRecorder.isTypeSupported?.(m)) return m;
  }
  return "";
}

type Phase = "idle" | "rec" | "busy";

/** Mikrofon tugmasi: bosib gapiriladi, yana bosilsa (yoki 15 soniyada) to'xtaydi va natija qaytadi. */
export function VoiceButton({ onResult, onError }: { onResult: (r: Extract<VoiceResult, { ok: true }>) => void; onError: (msg: string) => void }) {
  const [ready, setReady] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [secs, setSecs] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stream = useRef<MediaStream | null>(null);

  useEffect(() => {
    let live = true;
    voiceReadyAction()
      .then((v) => live && setReady(v))
      .catch(() => live && setReady(false));
    return () => {
      live = false;
      if (timer.current) clearInterval(timer.current);
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function cleanup() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }

  async function start() {
    if (ready === false) return onError("Ovozli kiritish hali ulanmagan. Admin Vercel'ga OPENAI_API_KEY qo'shishi kerak.");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      return onError("Bu brauzer ovoz yozishni qo'llamaydi. Qo'lda kiriting.");
    }
    let s: MediaStream;
    try {
      s = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return onError("Mikrofonga ruxsat berilmagan. Brauzer sozlamalarida mikrofonga ruxsat bering.");
    }
    stream.current = s;
    const mime = pickMime();
    const r = mime ? new MediaRecorder(s, { mimeType: mime }) : new MediaRecorder(s);
    const chunks: BlobPart[] = [];
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = async () => {
      cleanup();
      const blob = new Blob(chunks, { type: r.mimeType || mime || "audio/webm" });
      setPhase("busy");
      try {
        const fd = new FormData();
        fd.append("audio", blob, "ovoz");
        const res = await parseVoiceEntry(fd);
        if (res.ok) onResult(res);
        else onError(res.error);
      } catch {
        onError("Ovoz hozir ishlamayapti. Qo'lda kiriting.");
      } finally {
        setPhase("idle");
      }
    };
    rec.current = r;
    r.start();
    setSecs(0);
    setPhase("rec");
    const t0 = Date.now();
    timer.current = setInterval(() => {
      const n = Math.floor((Date.now() - t0) / 1000);
      setSecs(n);
      if (n >= MAX_SECONDS && r.state === "recording") r.stop();
    }, 250);
  }

  function stop() {
    if (rec.current?.state === "recording") rec.current.stop();
  }

  if (ready === false) return null; // kalit qo'shilmaguncha tugma ko'rinmaydi

  return (
    <button
      type="button"
      onClick={phase === "rec" ? stop : phase === "idle" ? start : undefined}
      disabled={phase === "busy" || ready === null}
      aria-label={phase === "rec" ? "Yozishni to'xtatish" : "Ovoz bilan to'ldirish"}
      className={`press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border px-4 text-sm font-semibold transition disabled:opacity-60 ${
        phase === "rec" ? "border-debt-600 bg-debt-600 text-white" : "border-slate-200 bg-white text-slate-700 active:bg-slate-50"
      }`}
    >
      {phase === "busy" ? (
        <>
          <Loader2 size={18} className="animate-spin" /> Tushunilmoqda…
        </>
      ) : phase === "rec" ? (
        <>
          <Square size={16} /> To'xtatish · {secs} / {MAX_SECONDS}
        </>
      ) : (
        <>
          <Mic size={18} /> Ovoz bilan to'ldirish
        </>
      )}
    </button>
  );
}
