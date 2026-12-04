import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

// Tezkor tekshiruv (optimistic). Haqiqiy himoya har bir sahifa va action ichida: requireSession().
export async function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const ok = await verifySessionToken(token, process.env.SESSION_SECRET?.trim());
  if (!ok) {
    const url = new URL("/login", request.url);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // login, Telegram webhook, statik fayllar va ikonkalar ochiq
  matcher: ["/((?!login|api/telegram|_next/static|_next/image|favicon.ico|icon|.*\\.(?:png|jpg|svg|ico|webp)$).*)"],
};
