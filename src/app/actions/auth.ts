"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { SESSION_COOKIE, SESSION_DAYS, createSessionToken } from "@/lib/session";

const attempts = new Map<string, { n: number; first: number }>();
const WINDOW_MS = 10 * 60_000;
const MAX_ATTEMPTS = 8;

const sha = (s: string) => createHash("sha256").update(s).digest();

export async function login(_prev: { error?: string } | null, formData: FormData): Promise<{ error?: string }> {
  const secret = env.sessionSecret();
  const expected = env.appPassword();
  if (!expected || !secret || secret.length < 32) {
    return { error: "Server sozlanmagan: APP_PASSWORD va SESSION_SECRET (kamida 32 belgi) kerak." };
  }

  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const now = Date.now();
  const rec = attempts.get(ip);
  if (rec && now - rec.first < WINDOW_MS && rec.n >= MAX_ATTEMPTS) {
    return { error: "Juda ko'p urinish. 10 daqiqadan keyin qayta urining." };
  }

  const given = String(formData.get("password") ?? "");
  const ok = timingSafeEqual(sha(given), sha(expected));
  if (!ok) {
    const fresh = !rec || now - rec.first >= WINDOW_MS;
    attempts.set(ip, { n: fresh ? 1 : rec.n + 1, first: fresh ? now : rec.first });
    await new Promise((r) => setTimeout(r, 600));
    return { error: "Parol noto'g'ri" };
  }

  attempts.delete(ip);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await createSessionToken(secret), {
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
