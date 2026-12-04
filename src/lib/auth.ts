import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

export async function hasSession(): Promise<boolean> {
  const jar = await cookies();
  return verifySessionToken(jar.get(SESSION_COOKIE)?.value, env.sessionSecret());
}

// Sahifalarda: kirmagan bo'lsa /login ga yuboradi.
export async function requireSession(): Promise<void> {
  if (!(await hasSession())) redirect("/login");
}

// Server action'larda: action'lar ochiq endpoint, shuning uchun HAR BIRIDA chaqiriladi.
export async function assertSession(): Promise<void> {
  if (!(await hasSession())) throw new Error("Sessiya tugagan. Qayta kiring.");
}
