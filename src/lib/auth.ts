import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { db } from "@/lib/supabase";
import { SESSION_COOKIE, readSessionToken, type Role } from "@/lib/session";

export interface CurrentUser {
  id: string;
  login: string;
  name: string;
  role: Role;
}

interface UserRow {
  id: string;
  login: string;
  name: string;
  role: Role;
  active: boolean;
  session_version: number;
}

// Foydalanuvchi holatini har so'rovda bazadan o'qimaslik uchun qisqa kesh (bloklash 30 soniyada kuchga kiradi).
const TTL_MS = 30_000;
const userCache = new Map<string, { row: UserRow | null; at: number }>();

export function forgetUser(id: string) {
  userCache.delete(id);
}

async function loadUser(id: string): Promise<UserRow | null> {
  const hit = userCache.get(id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.row;
  const { data, error } = await db()
    .from("app_users")
    .select("id,login,name,role,active,session_version")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Foydalanuvchini tekshirib bo'lmadi");
  const row = (data as UserRow | null) ?? null;
  userCache.set(id, { row, at: Date.now() });
  return row;
}

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const jar = await cookies();
  const s = await readSessionToken(jar.get(SESSION_COOKIE)?.value, env.sessionSecret());
  if (!s) return null;
  const u = await loadUser(s.uid);
  if (!u || !u.active || u.session_version !== s.ver || u.role !== s.role) return null;
  return { id: u.id, login: u.login, name: u.name || u.login, role: u.role };
});

// Sahifalarda: kirmagan bo'lsa /login, ruxsati yo'q bo'lsa bosh sahifa.
export async function requireUser(role?: Role): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (role === "admin" && u.role !== "admin") redirect("/");
  return u;
}

// Server action'larda: action'lar ochiq endpoint, shuning uchun HAR BIRIDA chaqiriladi.
export async function assertUser(role?: Role): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) throw new Error("Sessiya tugagan. Qayta kiring.");
  if (role === "admin" && u.role !== "admin") throw new Error("Bu amal faqat admin uchun.");
  return u;
}

export const isAdmin = (u: CurrentUser) => u.role === "admin";
