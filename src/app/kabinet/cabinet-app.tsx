"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Clock,
  Gift,
  Home,
  MapPin,
  Phone,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  Smartphone,
  Store,
  Tag,
  User,
  Wallet,
} from "lucide-react";
import { BrandLogo, BrandMark, ZebraStripes } from "@/components/brand";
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

type Tab = "home" | "nasiya" | "aksiya" | "profil";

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

// ---------- Asosiy qobiq: bo'limlar ----------
const TABS: Tab[] = ["home", "nasiya", "aksiya", "profil"];

// Bot tugmasi ?tab=nasiya bilan ochsa, to'g'ridan-to'g'ri shu bo'lim
function initialTab(): Tab {
  try {
    const t = new URLSearchParams(window.location.search).get("tab") as Tab | null;
    return t && TABS.includes(t) ? t : "home";
  } catch {
    return "home";
  }
}

function Portal({ data, onRefresh }: { data: Data; onRefresh: () => void }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [soon, setSoon] = useState<string | null>(null);

  const go = useCallback((t: Tab) => {
    webApp()?.HapticFeedback?.selectionChanged();
    setTab(t);
    window.scrollTo({ top: 0 });
  }, []);

  // Telegram "Orqaga" tugmasi: bo'limdan bosh sahifaga
  useEffect(() => {
    const bb = webApp()?.BackButton;
    if (!bb) return;
    const back = () => go("home");
    if (tab === "home") bb.hide();
    else {
      bb.show();
      bb.onClick(back);
    }
    return () => bb.offClick(back);
  }, [tab, go]);

  useEffect(() => {
    if (!soon) return;
    const t = setTimeout(() => setSoon(null), 2200);
    return () => clearTimeout(t);
  }, [soon]);

  const comingSoon = (label: string) => setSoon(`${label}: tez kunda`);

  return (
    <div className="mx-auto min-h-dvh max-w-md bg-canvas pb-[calc(5rem+env(safe-area-inset-bottom))]">
      <TopBar onRefresh={onRefresh} />
      {tab === "home" && <HomeTab data={data} go={go} comingSoon={comingSoon} />}
      {tab === "nasiya" && <NasiyaTab data={data} />}
      {tab === "aksiya" && <PromoTab />}
      {tab === "profil" && <ProfileTab data={data} />}

      {soon && (
        <div className="anim-toast fixed inset-x-4 top-16 z-40 mx-auto max-w-sm rounded-xl bg-ink px-4 py-3 text-center text-sm font-semibold text-white shadow-lg">
          {soon}
        </div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-md">
          {(
            [
              ["home", "Asosiy", Home],
              ["nasiya", "Nasiya", Wallet],
              ["aksiya", "Aksiyalar", Tag],
              ["profil", "Profil", User],
            ] as const
          ).map(([k, label, Icon]) => {
            const on = tab === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => go(k)}
                className={`relative flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold ${on ? "text-brand" : "text-slate-400"}`}
              >
                {on && <span className="absolute inset-x-7 top-0 h-0.5 rounded-full bg-accent" />}
                <Icon size={22} strokeWidth={on ? 2.4 : 2} />
                {label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

// ---------- Asosiy ----------
function HomeTab({ data, go, comingSoon }: { data: Data; go: (t: Tab) => void; comingSoon: (l: string) => void }) {
  const main = data.accounts[0];
  const balance = data.accounts.reduce((s, a) => s + a.balance, 0);
  const name = data.user.firstName || main.name;

  const services: { label: string; icon: React.ElementType; onClick: () => void; soon?: boolean }[] = [
    { label: "Nasiya", icon: Wallet, onClick: () => go("nasiya") },
    { label: "Aksiyalar", icon: Tag, onClick: () => go("aksiya") },
    { label: "Bonuslar", icon: Gift, onClick: () => comingSoon("Bonuslar"), soon: true },
    { label: "Buyurtma", icon: ShoppingBag, onClick: () => comingSoon("Buyurtma berish"), soon: true },
    { label: "Xaridlarim", icon: ReceiptText, onClick: () => comingSoon("Xaridlar tarixi"), soon: true },
    { label: "Do'kon", icon: Store, onClick: () => go("profil") },
  ];

  return (
    <main className="px-4 pt-4">
      <h1 className="text-xl font-extrabold text-brand">Assalomu alaykum, {name}!</h1>
      <p className="mb-4 text-sm text-ink-soft">{data.shop.name} do'koniga xush kelibsiz</p>

      {/* Mijoz kartasi */}
      <section className="relative mb-4 overflow-hidden rounded-[1.5rem] bg-brand text-white shadow-lg shadow-brand/20">
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-100">Mijoz kartasi</div>
              <div className="mt-1 truncate text-lg font-extrabold">{main.name}</div>
            </div>
            <div className="shrink-0 rounded-xl bg-white p-1">
              <BrandMark className="size-10" />
            </div>
          </div>
          <div className="tabular mt-6 text-2xl font-bold tracking-[0.15em]">{formatCode(main.code) || memberNumber(main.id)}</div>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-brand-100">
            <span className="truncate">{main.phone ?? ""}</span>
            <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 font-semibold">Bonus: tez kunda</span>
          </div>
        </div>
        <ZebraStripes className="h-2.5" />
      </section>

      {/* Nasiya qisqacha */}
      <button
        type="button"
        onClick={() => go("nasiya")}
        className="mb-5 flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3.5 text-left active:bg-slate-50"
      >
        <span className="flex items-center gap-3">
          <span className={`grid size-10 place-items-center rounded-full ${balance < 0 ? "bg-debt-50 text-debt-600" : "bg-brand-50 text-brand"}`}>
            <Wallet size={19} />
          </span>
          <span>
            <span className="block text-xs font-medium text-ink-soft">Nasiya hisobi</span>
            <span className={`tabular block text-lg font-extrabold ${balance < 0 ? "text-debt-600" : "text-brand"}`}>
              {balance < 0 ? `Qarz: ${fmt(-balance)} so'm` : balance > 0 ? `Haqingiz: ${fmt(balance)} so'm` : "Qarzingiz yo'q ✓"}
            </span>
          </span>
        </span>
        <ChevronRight size={20} className="text-slate-400" />
      </button>

      <h2 className="mb-2 font-bold text-brand">Xizmatlar</h2>
      <div className="mb-5 grid grid-cols-3 gap-2.5">
        {services.map(({ label, icon: Icon, onClick, soon }) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            className="relative flex flex-col items-center gap-2 rounded-2xl border border-line bg-white px-2 py-4 active:bg-slate-50"
          >
            {soon && (
              <span className="absolute right-1.5 top-1.5 rounded-full bg-accent-50 px-1.5 py-px text-[9px] font-bold text-accent-700">
                tez kunda
              </span>
            )}
            <span className={`grid size-11 place-items-center rounded-2xl ${soon ? "bg-slate-100 text-slate-500" : "bg-brand-50 text-brand"}`}>
              <Icon size={22} />
            </span>
            <span className="text-xs font-semibold text-slate-700">{label}</span>
          </button>
        ))}
      </div>

      <section className="mb-4 overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex gap-3 p-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-50 text-accent-700">
            <Tag size={19} />
          </span>
          <div>
            <div className="text-sm font-bold">Yangiliklar va aksiyalar</div>
            <p className="text-xs text-ink-soft">Chegirmalar, yangi mahsulotlar va do'kon yangiliklari shu yerda e'lon qilinadi.</p>
          </div>
        </div>
      </section>
    </main>
  );
}

// ---------- Nasiya ----------
function NasiyaTab({ data }: { data: Data }) {
  const [accountId, setAccountId] = useState<string>(data.accounts.length > 1 ? "all" : data.accounts[0].id);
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

  const byDay = new Map<string, typeof shown>();
  for (const t of shown) {
    const k = fmtDate(t.date);
    byDay.set(k, [...(byDay.get(k) ?? []), t]);
  }
  const groups = [...byDay.entries()];
  const status = balance < 0 ? "Qarzingiz" : balance > 0 ? "Haqingiz (oldindan to'langan)" : "Qarzingiz yo'q";

  return (
    <main className="px-4 pt-4">
      <h1 className="mb-3 text-xl font-extrabold text-brand">Nasiya</h1>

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

      <div className="mb-5 grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-line bg-white px-4 py-3">
          <div className="text-xs font-medium text-ink-soft">Bu oy olingan</div>
          <div className="tabular mt-0.5 text-lg font-bold text-debt-600">{fmt(monthDebt)}</div>
        </div>
        <div className="rounded-2xl border border-line bg-white px-4 py-3">
          <div className="text-xs font-medium text-ink-soft">Bu oy to'langan</div>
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
    </main>
  );
}

// ---------- Aksiyalar (keyinroq to'ldiriladi) ----------
function PromoTab() {
  return (
    <main className="px-4 pt-4">
      <h1 className="mb-3 text-xl font-extrabold text-brand">Aksiyalar</h1>
      <div className="overflow-hidden rounded-3xl border border-line bg-white">
        <div className="grid h-40 place-items-center bg-accent-50">
          <div className="flex items-end gap-3">
            <span className="grid size-16 place-items-center rounded-2xl bg-white text-accent-600 shadow-sm">
              <Tag size={30} />
            </span>
            <span className="grid size-12 place-items-center rounded-2xl bg-white text-debt-600 shadow-sm">
              <Gift size={24} />
            </span>
            <span className="grid size-14 place-items-center rounded-2xl bg-white text-brand shadow-sm">
              <ShoppingBag size={26} />
            </span>
          </div>
        </div>
        <div className="p-5 text-center">
          <h2 className="mb-1 text-lg font-extrabold text-brand">Tez kunda</h2>
          <p className="text-sm text-ink-soft">
            Chegirmalar, haftalik aksiyalar va bot mijozlari uchun maxsus takliflar shu yerda chiqadi. Yangi aksiya bo'lsa, Telegramga xabar keladi.
          </p>
        </div>
      </div>
    </main>
  );
}

// ---------- Profil va do'kon ----------
function ProfileTab({ data }: { data: Data }) {
  const fullName = [data.user.firstName, data.user.lastName].filter(Boolean).join(" ");
  const display = fullName || data.accounts[0].name;
  return (
    <main className="px-4 pt-4">
      <h1 className="mb-3 text-xl font-extrabold text-brand">Profil</h1>

      <section className="mb-4 rounded-2xl border border-line bg-white p-4">
        <div className="flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-full bg-brand text-lg font-extrabold text-white">
            {display.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <div className="truncate font-bold">{display}</div>
            {data.user.username && <div className="truncate text-xs text-ink-faint">@{data.user.username}</div>}
          </div>
        </div>
        <div className="mt-4 divide-y divide-line border-t border-line">
          {data.accounts.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0">
                <div className="truncate font-semibold">{a.name}</div>
                <div className="text-xs text-ink-faint">Mijoz ID: {formatCode(a.code) || memberNumber(a.id)}</div>
              </div>
              <span className="shrink-0 text-xs text-ink-soft">{a.phone ?? ""}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 rounded-xl bg-brand-50 px-3 py-2 text-xs text-brand-800">
          Nasiya va to'lov haqidagi xabarlar shu Telegram hisobingizga keladi.
        </p>
      </section>

      <h2 className="mb-2 font-bold text-brand">Do'kon</h2>
      <section className="overflow-hidden rounded-2xl border border-line bg-white">
        <ZebraStripes className="h-1.5" />
        <div className="p-4">
          <div className="mb-3 flex items-center gap-3">
            <BrandMark className="size-11" />
            <div>
              <div className="font-extrabold text-brand">{data.shop.name}</div>
              <div className="text-xs text-ink-soft">Mahallangizdagi do'kon</div>
            </div>
          </div>
          <div className="space-y-2 text-sm">
            {data.shop.address && <InfoRow icon={<MapPin size={16} />} text={data.shop.address} />}
            {data.shop.hours && <InfoRow icon={<Clock size={16} />} text={data.shop.hours} />}
            {data.shop.phone && <InfoRow icon={<Phone size={16} />} text={data.shop.phone} />}
            {!data.shop.address && !data.shop.hours && !data.shop.phone && (
              <p className="text-xs text-ink-faint">Manzil va ish vaqti tez orada qo'shiladi.</p>
            )}
          </div>
          {data.shop.phone && (
            <a
              href={`tel:${data.shop.phone.replace(/\s/g, "")}`}
              className="mt-4 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand font-semibold text-white"
            >
              <Phone size={17} /> Qo'ng'iroq qilish
            </a>
          )}
        </div>
      </section>
    </main>
  );
}

function InfoRow({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex items-start gap-2.5 text-slate-700">
      <span className="mt-0.5 text-brand">{icon}</span>
      <span>{text}</span>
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
      <div className="mb-2 h-6 w-48 rounded bg-slate-200/70" />
      <div className="mb-4 h-4 w-40 rounded bg-slate-200/50" />
      <div className="mb-4 h-44 rounded-[1.5rem] bg-brand/15" />
      <div className="mb-5 h-16 rounded-2xl bg-white ring-1 ring-line" />
      <div className="grid grid-cols-3 gap-2.5">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-24 rounded-2xl bg-white ring-1 ring-line" />
        ))}
      </div>
    </div>
  );
}
