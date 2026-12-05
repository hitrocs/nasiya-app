"use client";

import { Printer } from "lucide-react";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 font-semibold text-white"
    >
      <Printer size={18} /> Chop etish
    </button>
  );
}
