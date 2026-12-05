import { env } from "@/lib/env";
import { customersByChat, getTxnsForCustomers } from "@/lib/queries";
import { verifyInitData } from "@/lib/tg-webapp";

export const dynamic = "force-dynamic";

// Mijoz kabineti API. Kirish faqat Telegram imzolagan initData orqali: mijoz faqat o'z hisobini ko'radi.
export async function POST(req: Request) {
  const token = env.tgToken();
  if (!token) return Response.json({ ok: false, code: "not_configured" }, { status: 503 });

  const body = (await req.json().catch(() => null)) as { initData?: string } | null;
  const v = verifyInitData(String(body?.initData ?? ""), token);
  if (!v.ok) return Response.json({ ok: false, code: "unauthorized", reason: v.reason }, { status: 401 });

  // Shaxsiy chatda chat_id foydalanuvchi id'siga teng
  const chatId = v.user.id;

  try {
    const accounts = await customersByChat(chatId);
    if (!accounts.length) {
      return Response.json({ ok: false, code: "not_linked", bot: env.tgUsername() ?? null }, { status: 404 });
    }
    const txns = await getTxnsForCustomers(accounts.map((a) => a.id), 300);
    return Response.json(
      {
        ok: true,
        shop: { name: env.shopName(), phone: env.shopPhone() ?? null, address: env.shopAddress() ?? null, hours: env.shopHours() ?? null },
        user: { firstName: "", lastName: "", username: null }, // ism ishlatilmaydi: "hurmatli mijoz"
        accounts: accounts.map((a) => ({ id: a.id, code: a.code, name: a.code ? `ID ${String(a.code).slice(0, 3)} ${String(a.code).slice(3)}` : "Hisob", phone: a.phone, balance: a.balance, txnCount: a.txn_count, lastTxn: a.last_txn })),
        txns: txns.map((t) => ({ id: t.id, customerId: t.customer_id, type: t.type, amount: t.amount, note: t.note, date: t.date })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    console.error("kabinet", e);
    return Response.json({ ok: false, code: "server_error" }, { status: 500 });
  }
}
