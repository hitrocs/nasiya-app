import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, readSessionToken } from "@/lib/session";

// Tezkor tekshiruv (optimistic). Haqiqiy himoya har bir sahifa va action ichida: requireUser()/assertUser().
export async function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const s = await readSessionToken(token, process.env.SESSION_SECRET?.trim());
  if (!s) return NextResponse.redirect(new URL("/login", request.url));
  if (s.role !== "admin" && request.nextUrl.pathname.startsWith("/sozlamalar")) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // login, Telegram webhook, statik fayllar va ikonkalar ochiq
  matcher: ["/((?!login|kabinet|api/telegram|api/kabinet|api/cron|_next/static|_next/image|favicon.ico|icon|brand|.*\\.(?:png|jpg|svg|ico|webp)$).*)"],
};
