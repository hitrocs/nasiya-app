import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

let client: SupabaseClient | null = null;

// Service-role kaliti faqat serverda. Brauzerga hech qachon chiqmaydi.
export function db(): SupabaseClient {
  if (client) return client;
  const url = env.supabaseUrl();
  const key = env.serviceKey();
  if (!url || !key) throw new Error("Baza sozlanmagan: SUPABASE_URL va SUPABASE_SERVICE_ROLE_KEY kerak.");
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store", signal: init?.signal ?? AbortSignal.timeout(15000) }),
    },
  });
  return client;
}

export function dbError(e: { message?: string } | null, fallback = "Bazada xatolik"): Error {
  const msg = e?.message ?? fallback;
  if (/exceed_egress_quota/i.test(msg)) {
    return new Error("Supabase trafik limiti tugagan. Supabase hisobidagi tarifni tekshiring.");
  }
  return new Error(msg);
}
