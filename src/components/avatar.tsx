import { Send } from "lucide-react";
import type { StatusKey } from "@/lib/status";

// Mijoz avatari: ism bosh harflari, rangi statusga qarab; Telegram ulangan bo'lsa burchakda belgi
export const STATUS_TONE: Record<StatusKey, { avatar: string; text: string }> = {
  ishonchli: { avatar: "bg-brand-50 text-brand-700", text: "text-brand-700" },
  oddiy: { avatar: "bg-slate-100 text-slate-600", text: "text-slate-500" },
  kechiktiradi: { avatar: "bg-accent-50 text-accent-800", text: "text-accent-800" },
  xavfli: { avatar: "bg-debt-50 text-debt-700", text: "text-debt-700" },
  nasiya_yoq: { avatar: "bg-debt-600 text-white", text: "text-debt-700" },
  mashennik: { avatar: "bg-slate-900 text-white", text: "text-slate-900" },
};

export function initials(name: string) {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "?") + (w[1]?.[0] ?? "")).toUpperCase();
}

export function CustomerAvatar({ name, status, tg, size = "md" }: { name: string; status: StatusKey; tg?: boolean; size?: "md" | "lg" }) {
  const big = size === "lg";
  return (
    <div
      className={`relative grid shrink-0 place-items-center rounded-full font-bold ${STATUS_TONE[status].avatar} ${big ? "size-14 text-lg" : "size-10 text-sm"}`}
    >
      {initials(name)}
      {tg && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 grid place-items-center rounded-full bg-sky-500 text-white ring-2 ring-white ${big ? "size-6" : "size-[18px]"}`}
          title="Telegram ulangan"
        >
          <Send size={big ? 12 : 9} strokeWidth={2.6} />
        </span>
      )}
    </div>
  );
}
