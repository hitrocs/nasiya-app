"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Phone, RefreshCw, Smartphone } from "lucide-react";
import { BrandLogo, ZebraStripes } from "@/components/brand";
import { fmt, fmtDate, fmtTime, formatCode, resolveRange } from "@/lib/format";
import { memberNumber, sumInRange, withBalanceAfter, type CabAccount, type CabTxn } from "@/lib/cabinet";

interface TgWebApp {
  initData: string;
  ready: () => void;
  expand: () => void;
  close: () => void;
  setHeaderColor?: (c: string) => void;
  setBackgroundColor?: (c: string) => void;
  HapticFeedback?: { selectionChanged: () => void };
  BackButton?: { show: () => void; hide: () => void; onClick: (cb: () => void) => void; offClick: (cb: () => void) => void };
}
declare global {
  interface Window {
    Telegram?: { WebApp?: TgWebApp };
  }
}

interface Data {
  shop: { name: string; phone: string | null; address: string | null; hours: string | null };
  user: { firstName: string; lastName: string; username: string | null };
  accounts: CabAccount[];
  txns: CabTxn[];
}

type State =
  | { kind: "loading" }
  | { kind: "outside" }
  | { kind: "not_linked" }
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

export function CabinetApp() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [initData, setInitData] = useState("");

  const load = useCallback(async (d: string) => {
    setState({ kind: "loading" });
    try {
      const res = await fetch("/api/kabinet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initData: d }),
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (json.ok) setState({ kind: "ready", data: json as unknown as Data });
      else if (json.code === "not_linked") setState({ kind: "not_linked" });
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

  if (state.kind === "ready") return <Portal data={state.data} onRefresh={() => load(initData)} />;

  return (
    <div className="mx-auto min-h-dvh max-w-md bg-canvas">
      <TopBar />
      {state.kind === "loading" && <Skeleton />}
      {state.kind === "outside" && (
        <Notice icon={<Smartphone size={28} />} title="Telegram orqali oching">
          Shaxsiy kabinet do'konning Telegram boti ichida ishlaydi. Botni oching va «Kabinet» tugmasini bosing.
        </Notice>
      )}
      {state.kind === "not_linked" && (
        <Notice icon={<Phone size={28} />} title="Raqamingiz hali ulanmagan">
          Botga qaytib, do'kondagi telefon raqamingizni yuboring yoki 6 xonali mijoz ID raqamingizni yozing.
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
    </div>
  );
}

function TopBar({ onRefresh }: { onRefresh?: () => void }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
      <ZebraStripes className="h-1" />
      <div className="flex items-center justify-between px-4 py-2.5">
        <BrandLogo className="h-7" />
        {onRefresh && (
          <button type="button" aria-label="Yangilash" onClick={onRefresh} className="rounded-full p-2 text-slate-500 active:bg-slate-100">
            <RefreshCw size={18} />
          </button>
        )}
      </div>
    </header>
  );
}

// ---------- Yagona sahifa: nasiya ----------
export function Portal({ data, onRefresh }: { data: Data; onRefresh: () => void }) {
  const multi = data.accounts.length > 1;
  const [accountId, setAccountId] = useState<string>(multi ? "all" : data.accounts[0].id);
  const [filter, setFilter] = useState<"all" | "debt" | "pay">("all");

  const visibleAccounts = accountId === "all" ? data.accounts : data.accounts.filter((a) => a.id === accountId);
  const balance = visibleAccounts.reduce((s, a) => s + a.balance, 0);
  const allTxns = useMemo(() => withBalanceAfter(data.txns, data.accounts), [data.txns, data.accounts]);
  const accTxns = accountId === "all" ? allTxns : allTxns.filter((t) => t.customerId === accountId);
  const shown = filter === "all" ? accTxns : accTxns.filter((t) => t.type === filter);
  const month = resolveRange("month");
  const monthDebt = sumInRange(accTxns, "debt", month.from, month.to);
  const monthPay = sumInRange(accTxns, "pay", month.from, month.to);
  const lastPay = accTxns.find((t) => t.type === "pay");
  const lastDebt = accTxns.find((t) => t.type === "debt");
  const code = (a: CabAccount) => formatCode(a.code) || memberNumber(a.id);

  const byDay = new Map<string, typeof shown>();
  for (const t of shown) {
    const k = fmtDate(t.date);
    byDay.set(k, [...(byDay.get(k) ?? []), t]);
  }
  const groups = [...byDay.entries()];

  return (
    <div className="mx-auto min-h-dvh max-w-md bg-canvas pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <TopBar onRefresh={onRefresh} />
      <main className="px-4 pt-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h1 className="text-lg font-extrabold text-brand">Assalomu alaykum!</h1>
          {!multi && (
            <span className="tabular rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-ink-soft ring-1 ring-line">ID {code(data.accounts[0])}</span>
          )}
        </div>

        {multi && (
          <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">
            {[{ id: "all", label: "Hammasi" }, ...data.accounts.map((a) => ({ id: a.id, label: `ID ${code(a)}` }))].map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setAccountId(a.id)}
                className={`tabular shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold ${
                  accountId === a.id ? "border-brand bg-brand text-white" : "border-line bg-white text-slate-600"
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>
        )}

        {/* Qarz holati */}
        <section
          className={`mb-3 overflow-hidden rounded-[1.5rem] text-white shadow-lg ${balance < 0 ? "bg-debt-600 shadow-debt-600/20" : "bg-brand shadow-brand/20"}`}
        >
          <div className="p-5">
            <div className="text-sm font-medium text-white/80">
              {balance < 0 ? "Qarzingiz" : balance > 0 ? "Haqingiz (oldindan to'langan)" : "Nasiya hisobingiz"}
            </div>
            {balance === 0 ? (
              <div className="mt-1.5 text-3xl font-extrabold">Qarzingiz yo'q ✓</div>
            ) : (
              <div className="tabular mt-1.5 text-4xl font-extrabold tracking-tight">
                {fmt(Math.abs(balance))} <span className="text-lg font-medium text-white/80">so'm</span>
              </div>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-white/15 px-3 py-2">
                <div className="text-white/75">Oxirgi to'lov</div>
                <div className="tabular mt-0.5 font-semibold">{lastPay ? `${fmt(lastPay.amount)} · ${fmtDate(lastPay.date)}` : "—"}</div>
              </div>
              <div className="rounded-xl bg-white/15 px-3 py-2">
                <div className="text-white/75">Oxirgi nasiya</div>
                <div className="tabular mt-0.5 font-semibold">{lastDebt ? `${fmt(lastDebt.amount)} · ${fmtDate(lastDebt.date)}` : "—"}</div>
              </div>
            </div>
          </div>
          <ZebraStripes className="h-2.5" />
        </section>

        <div className="mb-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-line bg-white px-4 py-3">
            <div className="text-xs font-medium text-ink-soft">Bu oy nasiyaga olindi</div>
            <div className="tabular mt-0.5 text-lg font-bold text-debt-600">{fmt(monthDebt)}</div>
          </div>
          <div className="rounded-2xl border border-line bg-white px-4 py-3">
            <div className="text-xs font-medium text-ink-soft">Bu oy to'landi</div>
            <div className="tabular mt-0.5 text-lg font-bold text-brand">{fmt(monthPay)}</div>
          </div>
        </div>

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

        {groups.length === 0 && (
          <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-ink-faint">Amallar yo'q</p>
        )}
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
                        <div className="text-sm font-semibold">{t.type === "debt" ? "Nasiyaga olindi" : "To'lov qilindi"}</div>
                        <div className="truncate text-xs text-ink-faint">
                          {fmtTime(t.date)}
                          {t.note ? ` · ${t.note}` : ""}
                          {accountId === "all" && multi ? ` · ID ${code(data.accounts.find((a) => a.id === t.customerId) ?? data.accounts[0])}` : ""}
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

        <p className="mt-6 rounded-xl bg-brand-50 px-3 py-2.5 text-center text-xs text-brand-800">
          Har bir nasiya va to'lov haqida shu Telegramga xabar keladi.
          {data.shop.phone && (
            <>
              {" "}
              Savol bo'lsa:{" "}
              <a href={`tel:${data.shop.phone.replace(/\s/g, "")}`} className="font-semibold underline">
                {data.shop.phone}
              </a>
            </>
          )}
        </p>
      </main>
    </div>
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
      <div className="mb-3 h-6 w-48 rounded bg-slate-200/70" />
      <div className="mb-3 h-48 rounded-[1.5rem] bg-brand/15" />
      <div className="mb-5 grid grid-cols-2 gap-3">
        <div className="h-16 rounded-2xl bg-white ring-1 ring-line" />
        <div className="h-16 rounded-2xl bg-white ring-1 ring-line" />
      </div>
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="mb-2 h-14 rounded-2xl bg-white ring-1 ring-line" />
      ))}
    </div>
  );
}
