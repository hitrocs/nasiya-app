import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getCustomer, getCustomerTxns, getDefaultCreditLimit } from "@/lib/queries";
import { ageLevel, debtAgeDays, effectiveLimit } from "@/lib/debt";
import { autoStatus, customerStatus } from "@/lib/status";
import { customerBotUrl } from "@/lib/customer-link";
import { env } from "@/lib/env";
import QRCode from "qrcode";
import { CustomerView } from "@/components/customer-view";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const [c, txns, defLimit] = await Promise.all([getCustomer(id), getCustomerTxns(id), getDefaultCreditLimit().catch(() => null)]);
  if (!c) notFound();
  const age = debtAgeDays(c);
  const level = ageLevel(age);
  const limit = effectiveLimit(c.credit_limit, defLimit);
  const debt = Math.max(0, -c.balance);
  const overLimit = limit != null && debt > limit;
  const status = customerStatus(c);
  const auto = autoStatus(c);
  const botUrl = c.code ? customerBotUrl(c.code) : null;
  const qrSvg = botUrl
    ? await QRCode.toString(botUrl, { type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: "#04503b", light: "#ffffff" } })
    : null;

  return (
    <CustomerView
      c={c}
      txns={txns}
      status={status}
      auto={auto}
      age={age}
      level={level}
      limit={limit}
      overLimit={overLimit}
      botUrl={botUrl}
      qrSvg={qrSvg}
      botName={env.tgUsername() ?? null}
    />
  );
}
