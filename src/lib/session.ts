// Imzolangan sessiya cookie. Web Crypto ishlatiladi: proxy.ts ham, server ham bir xil kodni ishlatadi.
export const SESSION_COOKIE = "bc_session";
export const SESSION_DAYS = 30;

export type Role = "admin" | "staff";

export interface SessionData {
  uid: string;
  role: Role;
  ver: number;
  exp: number;
}

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// payload: exp~uid~role~ver
export async function createSessionToken(
  secret: string,
  s: { uid: string; role: Role; ver: number },
): Promise<string> {
  const exp = Date.now() + SESSION_DAYS * 86_400_000;
  const payload = [exp, s.uid, s.role, s.ver].join("~");
  return `${payload}.${await hmac(secret, payload)}`;
}

export async function readSessionToken(
  token: string | undefined,
  secret: string | undefined,
): Promise<SessionData | null> {
  if (!token || !secret) return null;
  const dot = token.lastIndexOf(".");
  if (dot < 1) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!safeEqual(sig, await hmac(secret, payload))) return null;
  const [expS, uid, role, verS] = payload.split("~");
  const exp = Number(expS);
  const ver = Number(verS);
  if (!Number.isFinite(exp) || exp < Date.now()) return null;
  if (!uid || (role !== "admin" && role !== "staff") || !Number.isFinite(ver)) return null;
  return { uid, role, ver, exp };
}
