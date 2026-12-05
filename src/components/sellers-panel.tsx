"use client";

import { useState } from "react";
import { Check, Pencil, Plus, UserRound, X } from "lucide-react";
import { createSeller, renameSeller, setSellerActive } from "@/app/actions/sellers";
import { Button, Card, inputCls } from "@/components/ui";
import { useToast } from "@/components/toast";
import type { Seller } from "@/lib/types";

type Res = { ok: boolean; message: string };

export function SellersPanel({ sellers }: { sellers: Seller[] }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  async function run(key: string, fn: () => Promise<Res>, after?: () => void) {
    setBusy(key);
    try {
      const r = await fn();
      toast(r.message, r.ok ? "success" : "error");
      if (r.ok) after?.();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Xatolik", "error");
    } finally {
      setBusy(null);
    }
  }

  const active = sellers.filter((s) => s.active);
  const hidden = sellers.filter((s) => !s.active);

  return (
    <Card className="mb-3">
      <h2 className="mb-1 font-semibold">Sotuvchilar</h2>
      <p className="mb-3 text-xs text-ink-soft">
        Nasiya yoki to'lov kiritilganda «Kim tomonidan?» deb shu ro'yxatdan tanlanadi. Do'kondagi umumiy telefon va noutbukda ishlaydigan
        har bir xodimni qo'shing. Ro'yxat bo'sh bo'lsa, tanlov so'ralmaydi.
      </p>

      <div className="divide-y divide-line">
        {active.map((s) => (
          <div key={s.id} className="flex items-center gap-2 py-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-50 text-brand">
              <UserRound size={16} />
            </span>
            {editId === s.id ? (
              <form
                className="flex flex-1 items-center gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(s.id, () => renameSeller(s.id, editName), () => setEditId(null));
                }}
              >
                <input className={inputCls + " py-2"} value={editName} onChange={(e) => setEditName(e.target.value)} autoFocus maxLength={60} />
                <button type="submit" disabled={busy === s.id} aria-label="Saqlash" className="rounded-full p-2 text-brand hover:bg-brand-50">
                  <Check size={18} />
                </button>
                <button type="button" onClick={() => setEditId(null)} aria-label="Bekor" className="rounded-full p-2 text-slate-400 hover:bg-slate-100">
                  <X size={18} />
                </button>
              </form>
            ) : (
              <>
                <span className="flex-1 truncate text-sm font-semibold">{s.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    setEditId(s.id);
                    setEditName(s.name);
                  }}
                  aria-label="Ismni o'zgartirish"
                  className="rounded-full p-2 text-slate-400 hover:bg-slate-100"
                >
                  <Pencil size={16} />
                </button>
                <button
                  type="button"
                  disabled={busy === s.id}
                  onClick={() => run(s.id, () => setSellerActive(s.id, false))}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-debt-700 hover:bg-debt-50"
                >
                  Olib tashlash
                </button>
              </>
            )}
          </div>
        ))}
        {active.length === 0 && <p className="py-2 text-sm text-ink-faint">Hali sotuvchi qo'shilmagan</p>}
      </div>

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run("add", () => createSeller(newName), () => setNewName(""));
        }}
      >
        <input className={inputCls} placeholder="Ism familiya, masalan: Dilshod Karimov" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={60} />
        <Button type="submit" loading={busy === "add"} className="shrink-0 px-3">
          <Plus size={18} />
        </Button>
      </form>

      {hidden.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-ink-faint">Olib tashlanganlar ({hidden.length})</summary>
          <div className="mt-2 space-y-1">
            {hidden.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                <span className="text-slate-500">{s.name}</span>
                <button
                  type="button"
                  disabled={busy === s.id}
                  onClick={() => run(s.id, () => setSellerActive(s.id, true))}
                  className="text-xs font-semibold text-brand"
                >
                  Qaytarish
                </button>
              </div>
            ))}
          </div>
        </details>
      )}
    </Card>
  );
}
