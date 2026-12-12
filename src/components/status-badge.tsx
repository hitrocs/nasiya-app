import { ShieldAlert, ShieldCheck, ShieldX } from "lucide-react";
import { STATUS, type StatusKey } from "@/lib/status";

export function StatusBadge({ status, days, size = "sm" }: { status: StatusKey; days?: number | null; size?: "sm" | "md" }) {
  const m = STATUS[status];
  const Icon = status === "ishonchli" ? ShieldCheck : status === "mashennik" || status === "nasiya_yoq" ? ShieldX : ShieldAlert;
  const showIcon = status !== "oddiy";
  const withDays = (status === "kechiktiradi" || status === "xavfli") && days != null;
  return (
    <span
      title={m.hint || m.label}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full font-bold ring-1 ring-inset ${m.badge} ${
        size === "md" ? "px-2.5 py-1 text-[13px]" : "px-2 py-0.5 text-[11px]"
      }`}
    >
      {showIcon && <Icon size={size === "md" ? 14 : 11} />}
      {m.label}
      {withDays && <span className="tabular font-semibold opacity-80">· {days} kun</span>}
    </span>
  );
}
