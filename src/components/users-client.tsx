"use client";

import { useState } from "react";
import { KeyRound, ShieldCheck, UserPlus, UserRound } from "lucide-react";
import { changeOwnPassword, createUser, resetUserPassword, setUserActive } from "@/app/actions/settings";
import { Button, Card, Field, Modal, inputCls } from "@/components/ui";
import { useToast } from "@/components/toast";
import { useMe } from "@/components/me";
import type { AppUserRow } from "@/lib/queries";

type Res = { ok: boolean; message: string };

function useRun() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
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
  return { busy, run };
}

export function UsersPanel({ users }: { users: AppUserRow[] }) {
  const me = useMe();
  const { busy, run } = useRun();
  const [adding, setAdding] = useState(false);
  const [resetFor, setResetFor] = useState<AppUserRow | null>(null);
  const [ownPw, setOwnPw] = useState(false);

  return (
    <Card className="mb-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold">Foydalanuvchilar</h2>
        <Button tone="soft" className="min-h-10 px-3 text-sm" onClick={() => setAdding(true)}>
          <UserPlus size={17} /> Qo'shish
        </Button>
      </div>
      <p className="mb-3 text-xs text-ink-soft">
        <b>Admin</b>: hamma narsa. <b>Xodim</b>: barcha bo'limlarni ko'radi, nasiya va to'lov yozadi, mijoz qo'shadi, raqami yo'q mijozga raqam
        qo'shadi, kassaga yozadi. Xodim hech narsani o'chira olmaydi, mijozni tahrirlay olmaydi va Sozlamalarga kira olmaydi.
      </p>
      <div className="divide-y divide-line">
        {users.map((u) => (
          <div key={u.id} className={`flex items-center justify-between gap-2 py-2.5 ${u.active ? "" : "opacity-50"}`}>
            <div className="flex min-w-0 items-center gap-3">
              <div className={`grid size-9 shrink-0 place-items-center rounded-full ${u.role === "admin" ? "bg-brand text-white" : "bg-brand-50 text-brand"}`}>
                {u.role === "admin" ? <ShieldCheck size={17} /> : <UserRound size={17} />}
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">
                  {u.name}
                  {u.login === me.login && <span className="ml-1.5 text-xs font-medium text-accent-700">(siz)</span>}
                </div>
                <div className="truncate text-xs text-ink-faint">
                  {u.login} · {u.role === "admin" ? "Admin" : "Xodim"}
                  {!u.active && " · bloklangan"}
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {u.login === me.login ? (
                <button type="button" onClick={() => setOwnPw(true)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand hover:bg-brand-50">
                  Parolim
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setResetFor(u)}
                    aria-label="Parolni yangilash"
                    className="rounded-full p-2 text-slate-500 hover:bg-slate-100"
                  >
                    <KeyRound size={17} />
                  </button>
                  <button
                    type="button"
                    disabled={busy === u.id}
                    onClick={() => run(u.id, () => setUserActive(u.id, !u.active))}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${u.active ? "text-debt-700 hover:bg-debt-50" : "text-brand hover:bg-brand-50"}`}
                  >
                    {u.active ? "Bloklash" : "Faollashtirish"}
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {adding && <AddUserDialog onClose={() => setAdding(false)} />}
      {resetFor && (
        <PasswordDialog
          title={`${resetFor.name}: yangi parol`}
          onClose={() => setResetFor(null)}
          onSave={(pw) => resetUserPassword(resetFor.id, pw)}
        />
      )}
      {ownPw && <PasswordDialog title="Parolimni o'zgartirish" askCurrent onClose={() => setOwnPw(false)} onSave={(pw, cur) => changeOwnPassword(cur ?? "", pw)} />}
    </Card>
  );
}

function AddUserDialog({ onClose }: { onClose: () => void }) {
  const { busy, run } = useRun();
  const [login, setLogin] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"staff" | "admin">("staff");
  return (
    <Modal title="Yangi foydalanuvchi" onClose={busy ? () => {} : onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run("add", () => createUser({ login, name, password, role }), onClose);
        }}
      >
        <Field label="Ism" hint="Masalan: Dilshod">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={60} />
        </Field>
        <Field label="Login" hint="Lotin harflari va raqamlar, masalan: dilshod">
          <input
            className={inputCls}
            value={login}
            onChange={(e) => setLogin(e.target.value.toLowerCase().replace(/\s/g, ""))}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={32}
          />
        </Field>
        <Field label="Parol" hint="Kamida 6 belgi">
          <input className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} type="text" autoComplete="new-password" maxLength={72} />
        </Field>
        <div className="mb-4 grid grid-cols-2 gap-2">
          {(["staff", "admin"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              className={`min-h-11 rounded-xl border text-sm font-semibold ${role === r ? "border-brand bg-brand-50 text-brand" : "border-line text-slate-600"}`}
            >
              {r === "staff" ? "Xodim" : "Admin"}
            </button>
          ))}
        </div>
        <Button type="submit" loading={busy === "add"} className="w-full">
          Qo'shish
        </Button>
      </form>
    </Modal>
  );
}

function PasswordDialog({
  title,
  askCurrent,
  onClose,
  onSave,
}: {
  title: string;
  askCurrent?: boolean;
  onClose: () => void;
  onSave: (pw: string, current?: string) => Promise<Res>;
}) {
  const { busy, run } = useRun();
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  return (
    <Modal title={title} onClose={busy ? () => {} : onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run("pw", () => onSave(pw, current), onClose);
        }}
      >
        {askCurrent && (
          <Field label="Joriy parol">
            <input className={inputCls} type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" autoFocus />
          </Field>
        )}
        <Field label="Yangi parol" hint="Kamida 6 belgi">
          <input className={inputCls} type="text" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" autoFocus={!askCurrent} maxLength={72} />
        </Field>
        <Button type="submit" loading={busy === "pw"} className="w-full">
          Saqlash
        </Button>
      </form>
    </Modal>
  );
}
