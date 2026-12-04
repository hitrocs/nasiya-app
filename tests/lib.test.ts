import { test } from "node:test";
import assert from "node:assert/strict";
import { fmt, signed, formatPhone, isValidPhone, toE164, parseAmount, resolveRange, fmtDateTime, phoneDigits } from "../src/lib/format";
import { createSessionToken, verifySessionToken } from "../src/lib/session";
import { buildSmsText, buildTelegramText } from "../src/lib/messages";

const NB = " ";

test("fmt / signed", () => {
  assert.equal(fmt(1234567), `1${NB}234${NB}567`);
  assert.equal(fmt(0), "0");
  assert.equal(fmt(999), "999");
  assert.equal(signed(-50000), `−50${NB}000`);
  assert.equal(signed(50000), `+50${NB}000`);
  assert.equal(signed(0), "0");
});

test("telefon: format, tekshiruv, E.164", () => {
  assert.equal(formatPhone("998901234567"), "+998 90 123 45 67");
  assert.equal(formatPhone("+998 90 123 45 67"), "+998 90 123 45 67");
  assert.equal(formatPhone("901234567"), "+998 90 123 45 67");
  assert.equal(formatPhone(""), "+998");
  assert.equal(isValidPhone("+998 90 123 45 67"), true);
  assert.equal(isValidPhone("+998 90 123"), false);
  assert.equal(isValidPhone("+998"), false);
  assert.equal(isValidPhone(null), false);
  assert.equal(toE164("+998 90 123 45 67"), "+998901234567");
  assert.equal(toE164("+998 90"), null);
  assert.equal(phoneDigits("+998 (90) 123-45-67"), "998901234567");
});

test("summa tekshiruvi", () => {
  assert.equal(parseAmount("50 000"), 50000);
  assert.equal(parseAmount(0), 0);
  assert.equal(parseAmount(-5), 0);
  assert.equal(parseAmount(1.5), 0);
  assert.equal(parseAmount("abc"), 0);
  assert.equal(parseAmount(2_000_000_000_000), 0);
});

test("sana oralig'i Toshkent vaqti bilan (UTC+5)", () => {
  // 2026-12-04 19:30 UTC = 2026-12-05 00:30 Toshkent
  const now = new Date("2026-12-04T19:30:00Z");
  const today = resolveRange("today", undefined, undefined, now);
  assert.equal(today.from.toISOString(), "2026-12-04T19:00:00.000Z");
  assert.equal(today.to.toISOString(), "2026-12-05T19:00:00.000Z");
  const week = resolveRange("week", undefined, undefined, now);
  assert.equal(week.from.toISOString(), "2026-11-28T19:00:00.000Z");
  // Oy chegarasi: 31-dekabr 20:00 UTC = 1-yanvar 01:00 Toshkent
  const m = resolveRange("month", undefined, undefined, new Date("2026-12-31T20:00:00Z"));
  assert.equal(m.from.toISOString(), "2026-12-31T19:00:00.000Z");
  assert.equal(m.to.toISOString(), "2027-01-31T19:00:00.000Z");
  const c = resolveRange("custom", "2026-12-01", "2026-12-03", now);
  assert.equal(c.from.toISOString(), "2026-11-30T19:00:00.000Z");
  assert.equal(c.to.toISOString(), "2026-12-03T19:00:00.000Z");
  // noto'g'ri sana: "bugun"ga qaytadi
  assert.equal(resolveRange("custom", "xx", undefined, now).key, "today");
  assert.equal(fmtDateTime("2026-12-04T19:30:00Z"), "05.12.2026 00:30");
});

test("sessiya tokeni", async () => {
  const secret = "0123456789abcdef0123456789abcdef";
  const t = await createSessionToken(secret);
  assert.equal(await verifySessionToken(t, secret), true);
  assert.equal(await verifySessionToken(t, "x".repeat(32)), false);
  assert.equal(await verifySessionToken(t + "0", secret), false);
  assert.equal(await verifySessionToken(undefined, secret), false);
  assert.equal(await verifySessionToken("garbage", secret), false);
  const expired = `${Date.now() - 1000}.deadbeef`;
  assert.equal(await verifySessionToken(expired, secret), false);
  // muddati o'zgartirilgan token (imzo mos kelmaydi)
  const [, sig] = t.split(".");
  assert.equal(await verifySessionToken(`${Date.now() + 999999999}.${sig}`, secret), false);
});

test("SMS matni: ASCII, 160 belgidan oshmaydi", () => {
  const base = { customerName: "Abdulaziz Karimov", date: "2026-12-04T09:30:00Z", note: "" };
  const debt = buildSmsText({ ...base, type: "debt", amount: 150000, balanceAfter: -1250000 }, "Smart Market");
  assert.match(debt, /Nasiya \+150 000 so'm/);
  assert.match(debt, /Jami qarz: 1 250 000 so'm/);
  assert.ok(debt.startsWith("Smart Market: Abdulaziz,"));
  assert.ok(debt.length <= 160, `uzun: ${debt.length}`);
  assert.ok(/^[\x20-\x7E]+$/.test(debt), "ASCII bo'lmagan belgi bor: " + debt);

  const pay = buildSmsText({ ...base, type: "pay", amount: 50000, balanceAfter: 0 }, "Smart Market");
  assert.match(pay, /To'lov 50 000 so'm qabul qilindi/);
  assert.match(pay, /Qarzingiz yo'q/);
  const credit = buildSmsText({ ...base, type: "pay", amount: 80000, balanceAfter: 30000 }, "Smart Market");
  assert.match(credit, /Haqingiz: 30 000 so'm/);
});

test("Telegram matni: HTML qochirilgan", () => {
  const t = buildTelegramText(
    { customerName: "A<b>li", type: "debt", amount: 1000, note: "<script>", date: "2026-12-04T09:30:00Z", balanceAfter: -1000 },
    "Do'kon & Ko",
  );
  assert.ok(!t.includes("<script>"));
  assert.ok(t.includes("A&lt;b&gt;li"));
  assert.ok(t.includes("Do'kon &amp; Ko"));
  assert.ok(t.includes(`Jami qarz: <b>1${NB}000 so'm</b>`));
});
