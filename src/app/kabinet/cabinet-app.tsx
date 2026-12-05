"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Bell, BellOff, Loader2, Phone, RefreshCw, Smartphone } from "lucide-react";
import { BrandLogo, BrandMark, ZebraStripes } from "@/components/brand";
import { fmt, fmtDate, fmtTime, resolveRange } from "@/lib/format";
import { sumInRange, withBalanceAfter, type CabAccount, type CabTxn } from "@/lib/cabinet";

interface TgWebApp {
  initData: string;
  ready: () => void;
  expand: () => void;
  close: () => void;
  setHeaderColor?: (c: string) => void;
  setBackgroundColor?: (c: string) => void;
  HapticFeedback?: { impactOccurred: (s: "light" | "medium") => void; notificationOccurred: (s: "success" | "error") => void };
  openTelegramLink?: (url: string) => void;
}
declare global {
  interface Window {
    Telegram?: { WebApp?: TgWebApp };
  }
}

interface Data {
  shop: { name: string; phone: string | null };
  user: { firstName: string };
  notify: boolean;
  accounts: CabAccount[];
  txns: CabTxn[];
}

type State =
  | { kind: "loading" }
  | { kind: "outside" }
  | { kind: "not_linked"; bot: string | null }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: Data };

const webApp = () => (typeof window !== "undefined" ? window.Telegram?.WebApp : undefined);

// initData: avval Telegram skriptidan, bo'lmasa URL dagi #tgWebAppData dan
function readInitData(): string {
  const fromSdk = webApp()?.initData;
  if (fromSdk) return fromSdk;
  try {
    return new URLSearchParams(window.location.hash.slice(1)).get("tgWebAppData") ?? "";
  } catch {
    return "";
  }
}

async function waitForInitData(ms = 2500): Promise<string> {
  const start = Date.now();
  for (;;) {
    const d = readInitData();
    if (d || Date.now() - start > ms) return d;
    await new Promise((r) => setTimeout(r, 100));
  }
}

async function api(body: Record<string, unknown>) {
  const res = await fetch("/api/kabinet", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

export function CabinetApp() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [initData, setInitData] = useState("");

  const load = useCallback(async (d: string) => {
    setState({ kind: "loading" });
    try {
      const { json } = await api({ initData: d, action: "load" });
      if (json.ok) setState({ kind: "ready", data: json as unknown as Data });
      else if (json.code === "not_linked") setState({ kind: "not_linked", bot: (json.bot as string) ?? null });
      else if (json.code === "unauthorized") setState({ kind: "error", message: "Kabinetni bot ichidagi tugma orqali qayta oching." });
      else setState({ kind: "error", message: "Ma'lumotni yuklab bo'lmadi. Birozdan keyin urinib ko'ring." });
    } catch {
      setState({ kind: "error", message: "Internetga ulanishni tekshiring." });
    }
  }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      const d = await waitForInitData();
      const tg = webApp();
      tg?.ready();
      tg?.expand();
      tg?.setHeaderColor?.("#ffffff");
      tg?.setBackgroundColor?.("#faf7f1");
      if (!live) return;
      if (!d) return setState({ kind: "outside" });
      setInitData(d);
      void load(d);
    })();
    return () => {
      live = false;
    };
  }, [load]);

  return (
    <div className="mx-auto min-h-dvh max-w-md bg-canvas pb-10">
      <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
        <ZebraStripes className="h-1" />
        <div className="flex items-center justify-between px-4 py-2.5">
          <BrandLogo className="h-7" />
          {state.kind === "ready" && (
            <button
              type="button"
              aria-label="Yangilash"
              onClick={() => load(initData)}
              className="rounded-full p-2 text-slate-500 active:bg-slate-100"
            >
              <RefreshCw size={18} />
            </button>
          )}
        </div>
      </header>

      {state.kind === "loading" && <Skeleton />}
      {state.kind === "outside" && (
        <Notice icon={<Smartphone size={28} />} title="Telegram orqali oching">
          Shaxsiy kabinet do'konning Telegram boti ichida ishlaydi. Botni oching va «Kabinet» tugmasini bosing.
        </Notice>
      )}
      {state.kind === "not_linked" && (
        <Notice icon={<Phone size={28} />} title="Raqamingiz hali ulanmagan">
          Botga qaytib, <b>/start</b> ni bosing va «Raqamni yuborish» tugmasi orqali do'kondagi telefon raqamingizni yuboring.
          <button type="button" onClick={() => webApp()?.close()} className="mt-4 min-h-11 w-full rounded-xl bg-brand font-semibold text-white">
            Botga qaytish
          </button>
        </Notice>
      )}
      {state.kind === "error" && (
        <Notice icon={<RefreshCw size={28} />} title="Xatolik">
          {state.message}
          {initData && (
            <button type="button" onClick={() => load(initData)} className="mt-4 min-h-11 w-full rounded-xl bg-brand font-semibold text-white">
              Qayta urinish
            </button>
          )}
        </Notice>
      )}
      {state.kind === "ready" && (
        <Cabinet
          data={state.data}
          initData={initData}
          onNotifyChange={(on) => setState({ kind: "ready", data: { ...state.data, notify: on } })}
        />
      )}
    </div>
  );
}

function Cabinet({ data, initData, onNotifyChange }: { data: Data; initData: string; onNotifyChange: (on: boolean) => void }) {
  const [accountId, setAccountId] = useState<string>(data.accounts.length > 1 ? "all" : data.accounts[0].id);
  const [filter, setFilter] = useState<"all" | "debt" | "pay">("all");
  const [saving, setSaving] = useState(false);

  const visibleAccounts = accountId === "all" ? data.accounts : data.accounts.filter((a) => a.id === accountId);
  const balance = visibleAccounts.reduce((s, a) => s + a.balance, 0);
  const allTxns = useMemo(() => withBalanceAfter(data.txns, data.accounts), [data.txns, data.accounts]);
  const accTxns = accountId === "all" ? allTxns : allTxns.filter((t) => t.customerId === accountId);
  const shown = filter === "all" ? accTxns : accTxns.filter((t) => t.type === filter);
  const month = resolveRange("month");
  const monthDebt = sumInRange(accTxns, "debt", month.from, month.to);
  const monthPay = sumInRange(accTxns, "pay", month.from, month.to);
  const lastPay = accTxns.find((t) => t.type === "pay");

  const byDay = new Map<string, typeof shown>();
  for (const t of shown) {
    const k = fmtDate(t.date);
    byDay.set(k, [...(byDay.get(k) ?? []), t]);
  }
  const groups = [...byDay.entries()];

  async function toggleNotify() {
    const next = !data.notify;
    setSaving(true);
    try {
      const { json } = await api({ initData, action: "notify", on: next });
      if (json.ok) {
        onNotifyChange(next);
        webApp()?.HapticFeedback?.notificationOccurred("success");
      } else {
        webApp()?.HapticFeedback?.notificationOccurred("error");
      }
    } finally {
      setSaving(false);
    }
  }

  const status = balance < 0 ? "Qarzingiz" : balance > 0 ? "Haqingiz (oldindan to'langan)" : "Qarzingiz yo'q";

  return (
    <main className="px-4 pt-4">
      <p className="mb-3 text-sm text-ink-soft">
        Assalomu alaykum{data.user.firstName ? `, ${data.user.firstName}` : ""}!
      </p>

      {data.accounts.length > 1 && (
        <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">
          {[{ id: "all", name: "Hammasi" }, ...data.accounts].map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setAccountId(a.id)}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold ${
                accountId === a.id ? "border-brand bg-brand text-white" : "border-line bg-white text-slate-600"
              }`}
            >
              {a.name}
            </button>
          ))}
        </div>
      )}

      <section className="mb-3 overflow-hidden rounded-[1.5rem] bg-brand text-white shadow-lg shadow-brand/20">
        <div className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-brand-100">{status}</span>
            {balance === 0 && <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold">✓ Hisob yopiq</span>}
          </div>
          <div className="tabular mt-1.5 text-4xl font-extrabold tracking-tight">
            {fmt(Math.abs(balance))} <span className="text-lg font-medium text-brand-100">so'm</span>
          </div>
          {lastPay && (
            <div className="mt-2 text-xs text-brand-100">
              Oxirgi to'lov: {fmt(lastPay.amount)} so'm · {fmtDate(lastPay.date)}
            </div>
          )}
        </div>
        <ZebraStripes className="h-2.5" />
      </section>

      <div className="mb-3 grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-line bg-white px-4 py-3">
          <div className="text-xs font-medium text-ink-soft">Bu oy olingan</div>
          <div className="tabular mt-0.5 text-lg font-bold text-debt-600">{fmt(monthDebt)}</div>
        </div>
        <div className="rounded-2xl border border-line bg-white px-4 py-3">
          <div className="text-xs font-medium text-ink-soft">Bu oy to'langan</div>
          <div className="tabular mt-0.5 text-lg font-bold text-brand">{fmt(monthPay)}</div>
        </div>
      </div>

      <button
        type="button"
        onClick={toggleNotify}
        disabled={saving}
        className="mb-5 flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-left"
      >
        <span className="flex items-center gap-3">
          <span className={`grid size-9 place-items-center rounded-full ${data.notify ? "bg-brand-50 text-brand" : "bg-slate-100 text-slate-500"}`}>
            {data.notify ? <Bell size={18} /> : <BellOff size={18} />}
          </span>
          <span>
            <span className="block text-sm font-semibold">Xabarnoma</span>
            <span className="block text-xs text-ink-soft">
              {data.notify ? "Har bir nasiya va to'lov haqida xabar olasiz" : "O'chirilgan: xabar kelmaydi"}
            </span>
          </span>
        </span>
        {saving ? (
          <Loader2 size={20} className="animate-spin text-slate-400" />
        ) : (
          <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${data.notify ? "bg-brand" : "bg-slate-300"}`}>
            <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-all ${data.notify ? "left-6" : "left-1"}`} />
          </span>
        )}
      </button>

      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-bold text-brand">Tarix</h2>
        <div className="flex gap-1 rounded-full bg-slate-100 p-1 text-xs font-semibold">
          {(
            [
              ["all", "Hammasi"],
              ["debt", "Nasiya"],
              ["pay", "To'lov"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`rounded-full px-3 py-1 ${filter === k ? "bg-white text-brand shadow-sm" : "text-slate-500"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {groups.length === 0 && <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-ink-faint">Amallar yo'q</p>}
      <div className="space-y-4">
        {groups.map(([day, items]) => (
          <div key={day}>
            <div className="mb-1.5 px-1 text-xs font-semibold text-ink-faint">{day}</div>
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
              {items.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`grid size-9 shrink-0 place-items-center rounded-full ${
                        t.type === "debt" ? "bg-debt-50 text-debt-600" : "bg-brand-50 text-brand"
                      }`}
                    >
                      {t.type === "debt" ? <ArrowUpRight size={18} /> : <ArrowDownLeft size={18} />}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold">{t.type === "debt" ? "Nasiya olindi" : "To'lov qilindi"}</div>
                      <div className="truncate text-xs text-ink-faint">
                        {fmtTime(t.date)}
                        {t.note ? ` · ${t.note}` : ""}
                        {accountId === "all" && data.accounts.length > 1
                          ? ` · ${data.accounts.find((a) => a.id === t.customerId)?.name ?? ""}`
                          : ""}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className={`tabular font-bold ${t.type === "debt" ? "text-debt-600" : "text-brand"}`}>
                      {t.type === "debt" ? "−" : "+"}
                      {fmt(t.amount)}
                    </div>
                    <div className="tabular text-[11px] text-ink-faint">
                      qoldiq {t.balanceAfter < 0 ? "−" : t.balanceAfter > 0 ? "+" : ""}
                      {fmt(Math.abs(t.balanceAfter))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      {data.txns.length >= 300 && <p className="mt-3 text-center text-xs text-ink-faint">Oxirgi 300 ta amal ko'rsatildi</p>}

      <footer className="mt-8 rounded-2xl border border-line bg-white p-4 text-center">
        <BrandMark className="mx-auto mb-2 size-10" />
        <p className="text-sm text-ink-soft">Hisob bo'yicha savol bo'lsa, do'konga murojaat qiling.</p>
        {data.shop.phone && (
          <a
            href={`tel:${data.shop.phone.replace(/\s/g, "")}`}
            className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-50 px-4 font-semibold text-brand"
          >
            <Phone size={17} /> {data.shop.phone}
          </a>
        )}
      </footer>
    </main>
  );
}

function Notice({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="px-4 pt-10">
      <div className="rounded-3xl border border-line bg-white p-6 text-center">
        <div className="mx-auto mb-3 grid size-14 place-items-center rounded-full bg-brand-50 text-brand">{icon}</div>
        <h1 className="mb-2 text-lg font-extrabold text-brand">{title}</h1>
        <div className="text-sm text-ink-soft">{children}</div>
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <div aria-busy="true" className="animate-pulse px-4 pt-4">
      <div className="mb-3 h-4 w-40 rounded bg-slate-200/70" />
      <div className="mb-3 h-36 rounded-[1.5rem] bg-brand/15" />
      <div className="mb-3 grid grid-cols-2 gap-3">
        <div className="h-16 rounded-2xl bg-slate-200/60" />
        <div className="h-16 rounded-2xl bg-slate-200/60" />
      </div>
      <div className="space-y-2">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="h-14 rounded-2xl bg-white ring-1 ring-line" />
        ))}
      </div>
    </div>
  );
}
