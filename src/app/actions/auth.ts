"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { db } from "@/lib/supabase";
import { hashPassword, verifyPassword } from "@/lib/password";
import { SESSION_COOKIE, SESSION_DAYS, createSessionToken, type Role } from "@/lib/session";

const attempts = new Map<string, { n: number; first: number }>();
const WINDOW_MS = 10 * 60_000;
const MAX_ATTEMPTS = 8;

const sha = (s: string) => createHash("sha256").update(s).digest();

interface LoginRow {
  id: string;
  role: Role;
  active: boolean;
  pass_hash: string;
  session_version: number;
}

// Bazada hali admin yo'q bo'lsa: "admin" logini va APP_PASSWORD bilan birinchi admin yaratiladi.
async function bootstrapAdmin(login: string, password: string): Promise<LoginRow | null> {
  const appPw = env.appPassword();
  if (login !== "admin" || !appPw) return null;
  const { count, error } = await db().from("app_users").select("id", { count: "exact", head: true }).eq("role", "admin");
  if (error || (count ?? 0) > 0) return null;
  if (!timingSafeEqual(sha(password), sha(appPw))) return null;
  const { data, error: insErr } = await db()
    .from("app_users")
    .insert({ login: "admin", name: "Admin", role: "admin", pass_hash: await hashPassword(password) })
    .select("id,role,active,pass_hash,session_version")
    .single();
  if (insErr) return null;
  return data as LoginRow;
}

export async function login(_prev: { error?: string } | null, formData: FormData): Promise<{ error?: string }> {
  const secret = env.sessionSecret();
  if (!secret || secret.length < 32) {
    return { error: "Server sozlanmagan: SESSION_SECRET (kamida 32 belgi) kerak." };
  }

  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const now = Date.now();
  const rec = attempts.get(ip);
  if (rec && now - rec.first < WINDOW_MS && rec.n >= MAX_ATTEMPTS) {
    return { error: "Juda ko'p urinish. 10 daqiqadan keyin qayta urining." };
  }

  const loginName = String(formData.get("login") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  let user: LoginRow | null = null;
  if (loginName && password) {
    const { data, error } = await db()
      .from("app_users")
      .select("id,role,active,pass_hash,session_version")
      .ilike("login", loginName)
      .maybeSingle();
    if (error) return { error: "Bazaga ulanib bo'lmadi. Keyinroq urining." };
    if (data) {
      const row = data as LoginRow;
      if (row.active && (await verifyPassword(password, row.pass_hash))) user = row;
    } else {
      user = await bootstrapAdmin(loginName, password);
    }
  }

  if (!user) {
    const fresh = !rec || now - rec.first >= WINDOW_MS;
    attempts.set(ip, { n: fresh ? 1 : rec.n + 1, first: fresh ? now : rec.first });
    await new Promise((r) => setTimeout(r, 600));
    return { error: "Login yoki parol noto'g'ri" };
  }

  attempts.delete(ip);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await createSessionToken(secret, { uid: user.id, role: user.role, ver: user.session_version }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
  redirect("/");
}

export async function logout() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}
