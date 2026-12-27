import { test } from "node:test";
import assert from "node:assert/strict";
import { fmt, signed, formatPhone, isValidPhone, toE164, parseAmount, resolveRange, fmtDateTime, phoneDigits } from "../src/lib/format";
import { createSessionToken, readSessionToken } from "../src/lib/session";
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

test("sessiya tokeni: foydalanuvchi va rol", async () => {
  const secret = "0123456789abcdef0123456789abcdef";
  const t = await createSessionToken(secret, { uid: "u-1", role: "staff", ver: 3 });
  const s = await readSessionToken(t, secret);
  assert.equal(s?.uid, "u-1");
  assert.equal(s?.role, "staff");
  assert.equal(s?.ver, 3);
  assert.equal(await readSessionToken(t, "x".repeat(32)), null);
  assert.equal(await readSessionToken(t + "0", secret), null);
  assert.equal(await readSessionToken(undefined, secret), null);
  assert.equal(await readSessionToken("garbage", secret), null);
  // rolni "admin"ga almashtirish imzoni buzadi
  const [payload, sig] = [t.slice(0, t.lastIndexOf(".")), t.slice(t.lastIndexOf(".") + 1)];
  assert.equal(await readSessionToken(`${payload.replace("staff", "admin")}.${sig}`, secret), null);
  // muddati o'tgan, lekin to'g'ri imzolangan token
  const old = await createSessionToken(secret, { uid: "u-1", role: "admin", ver: 1 });
  const p2 = old.slice(0, old.lastIndexOf(".")).split("~");
  p2[0] = String(Date.now() - 1000);
  const { createHmac } = await import("node:crypto");
  const forged = `${p2.join("~")}.${createHmac("sha256", secret).update(p2.join("~")).digest("hex")}`;
  assert.equal(await readSessionToken(forged, secret), null);
});

test("SMS matni: buyurtmachi bergan shablon bo'yicha", () => {
  // 05.12.2026 12:30 Toshkent = 07:30 UTC
  const base = { customerName: "Dilnoza", date: "2026-12-05T07:30:00Z" };
  assert.equal(
    buildSmsText({ ...base, type: "debt", amount: 45000, balanceAfter: -185000 }, "BESHCHINOR"),
    "Beshchinor do'konidan 45 000 so'mlik xarid nasiyaga yozildi.\nJami qarzingiz: 185 000 so'm\n\nSana: 05.12.2026 12:30",
  );
  assert.equal(
    buildSmsText({ ...base, type: "pay", amount: 100000, balanceAfter: -85000, note: "naqd" }, "BESHCHINOR"),
    "Beshchinor do'koni:\n100 000 so'm to'lovingiz qabul qilindi. Qolgan qarzingiz: 85 000 so'm.\n\nIzoh: naqd\nSana: 05.12.2026 12:30",
  );
  assert.equal(
    buildSmsText({ ...base, type: "pay", amount: 85000, balanceAfter: 0 }, "BESHCHINOR"),
    "Beshchinor do'koni:\n85 000 so'm to'lovingiz qabul qilindi. Qarzingiz to'liq yopildi. Rahmat!\n\nSana: 05.12.2026 12:30",
  );
  // haqdor: oxirida "Haqqingiz"
  assert.equal(
    buildSmsText({ ...base, type: "pay", amount: 100000, balanceAfter: -15000 + 30000 }, "BESHCHINOR"),
    "Beshchinor do'koni:\n100 000 so'm to'lovingiz qabul qilindi. Haqqingiz: 15 000 so'm.\n\nSana: 05.12.2026 12:30",
  );
  assert.match(buildSmsText({ ...base, type: "debt", amount: 5000, balanceAfter: 10000 }, "BESHCHINOR"), /\nHaqqingiz: 10 000 so'm\n/);

  // kirilcha qisqa izoh lotinga o'giriladi
  const cyr = buildSmsText({ ...base, type: "debt", amount: 45000, balanceAfter: -185000, note: "Нон, гўшт" }, "BESHCHINOR");
  assert.match(cyr, /Izoh: Non, go'sht\n/);
  assert.ok(/^[\x20-\x7E\n]+$/.test(cyr), "lotin bo'lmagan belgi bor: " + cyr);
  // uzun izoh sig'masa butunlay tushib qoladi
  const long = buildSmsText({ ...base, type: "pay", amount: 12_500_000, balanceAfter: -125_450_000, note: "x".repeat(90) }, "BESHCHINOR");
  assert.ok(long.length <= 160, `uzun: ${long.length}`);
  assert.ok(!long.includes("Izoh"));
});

test("Telegram matni: SMS bilan bir xil mazmun, HTML qochirilgan", () => {
  const t = buildTelegramText(
    { customerName: "A<b>li", type: "debt", amount: 45000, note: "<script>", date: "2026-12-05T07:30:00Z", balanceAfter: -185000 },
    "BESHCHINOR",
  );
  assert.ok(!t.includes("<script>"));
  assert.ok(t.includes("&lt;script&gt;"));
  assert.ok(t.includes(`Beshchinor do'konidan <b>45${NB}000 so'm</b>lik xarid nasiyaga yozildi.`));
  assert.ok(t.includes(`Jami qarzingiz: <b>185${NB}000 so'm</b>`));
  assert.ok(t.includes("Sana: 05.12.2026 12:30"));
  const noNote = buildTelegramText({ customerName: "X", type: "pay", amount: 1000, date: "2026-12-05T07:30:00Z", balanceAfter: 0 }, "BESHCHINOR");
  assert.ok(!noNote.includes("Izoh"));
  assert.ok(noNote.includes("Qarzingiz to'liq yopildi. Rahmat!"));
});

test("moizvonki manzili", async () => {
  const { moizvonkiBase } = await import("../src/lib/sms-url");
  assert.equal(moizvonkiBase("beshchinor"), "https://beshchinor.moizvonki.ru/api/v1");
  assert.equal(moizvonkiBase("beshchinor.moizvonki.ru"), "https://beshchinor.moizvonki.ru/api/v1");
  assert.equal(moizvonkiBase("https://beshchinor.moizvonki.ru/"), "https://beshchinor.moizvonki.ru/api/v1");
});

test("Telegram Mini App initData tekshiruvi", async () => {
  const { verifyInitData, signInitData } = await import("../src/lib/tg-webapp");
  const token = "123456:TEST-token";
  const now = Date.parse("2026-12-05T10:00:00Z");
  const authDate = String(Math.floor(now / 1000) - 60);
  const user = JSON.stringify({ id: 777, first_name: "Ali" });
  const good = signInitData({ auth_date: authDate, query_id: "AAA", user }, token);
  const r = verifyInitData(good, token, 86_400, now);
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.user.id, 777);
  // boshqa token bilan imzolangan
  assert.equal(verifyInitData(signInitData({ auth_date: authDate, user }, "999:other"), token, 86_400, now).ok, false);
  // foydalanuvchi id'si almashtirilgan
  assert.equal(verifyInitData(good.replace("777", "778"), token, 86_400, now).ok, false);
  // eskirgan
  assert.equal(verifyInitData(good, token, 30, now).ok, false);
  assert.equal(verifyInitData("", token).ok, false);
  assert.equal(verifyInitData("user=%7B%7D&hash=zz", token).ok, false);
});

test("kabinet: har amaldan keyingi qoldiq", async () => {
  const { withBalanceAfter, sumInRange } = await import("../src/lib/cabinet");
  const acc = [{ id: "a", name: "A", phone: null, balance: -30_000, txnCount: 3, lastTxn: null }];
  const txns = [
    { id: "1", customerId: "a", type: "debt" as const, amount: 50_000, note: null, date: "2026-12-01T08:00:00Z" },
    { id: "3", customerId: "a", type: "debt" as const, amount: 10_000, note: null, date: "2026-12-03T08:00:00Z" },
    { id: "2", customerId: "a", type: "pay" as const, amount: 30_000, note: null, date: "2026-12-02T08:00:00Z" },
  ];
  const r = withBalanceAfter(txns, acc);
  assert.deepEqual(r.map((t) => [t.id, t.balanceAfter]), [["3", -30_000], ["2", -20_000], ["1", -50_000]]);
  assert.equal(sumInRange(txns, "debt", new Date("2026-12-01T00:00:00Z"), new Date("2026-12-02T00:00:00Z")), 50_000);
});

test("qarz yoshi va limit", async () => {
  const { debtAgeDays, ageLevel, effectiveLimit, exceedsLimit } = await import("../src/lib/debt");
  const now = Date.parse("2026-12-05T10:00:00Z");
  const d = (days: number) => new Date(now - days * 86_400_000).toISOString();
  assert.equal(debtAgeDays({ balance: -100, last_pay: d(10), first_txn: d(90) }, now), 10);
  assert.equal(debtAgeDays({ balance: -100, last_pay: null, first_txn: d(45) }, now), 45);
  assert.equal(debtAgeDays({ balance: 0, last_pay: null, first_txn: d(45) }, now), null);
  assert.equal(ageLevel(29), "ok");
  assert.equal(ageLevel(30), "overdue");
  assert.equal(ageLevel(60), "danger");
  assert.equal(effectiveLimit(null, 500_000), 500_000);
  assert.equal(effectiveLimit(200_000, 500_000), 200_000);
  assert.equal(effectiveLimit(null, null), null);
  assert.deepEqual(exceedsLimit(-450_000, 100_000, 500_000), { exceeds: true, debtAfter: 550_000 });
  assert.deepEqual(exceedsLimit(-400_000, 100_000, 500_000), { exceeds: false, debtAfter: 500_000 });
  assert.deepEqual(exceedsLimit(50_000, 100_000, 30_000), { exceeds: true, debtAfter: 50_000 });
  assert.equal(exceedsLimit(-1_000_000, 1, null).exceeds, false);
});

test("kunlik hisobot matni", async () => {
  const { formatDailyReport } = await import("../src/lib/report-format");
  const t = formatDailyReport({
    shop: "BESHCHINOR",
    dateLabel: "05.12.2026",
    debt: { cnt: 12, sum: 450_000 },
    pay: { cnt: 4, sum: 300_000 },
    cash: { inCnt: 3, inSum: 2_000_000, outCnt: 1, outSum: 150_000 },
    totalDebt: 37_301_100,
    debtors: 183,
    overdue: { days: 30, cnt: 153, sum: 32_038_000 },
    phones: { withPhone: 15, customers: 283, addedToday: 3, tgLinked: 1 },
    staff: [{ login: "ali", debtCnt: 8, debtSum: 300_000, payCnt: 2, paySum: 100_000 }],
    topDebt: [{ name: "Vali <aka>", sum: 120_000 }],
    overLimit: [{ name: "Gani", amount: 90_000 }],
    risky: [{ name: "Sobir", amount: 40_000, status: "Xavfli" }],
    sales: { total: 3_620_000, naqd: 2_600_000, humo: 600_000, uzcard: 300_000, click: 120_000, closedBy: "ali" },
    expense: 1_400_000,
  });
  assert.match(t, /<b>Savdo: 3\u00a0620\u00a0000 so'm<\/b>/);
  assert.match(t, /Kunni yopdi: ali/);
  assert.match(t, /Ogohlantirishga qaramay berilgan nasiya: 1 ta/);
  assert.match(t, /Sobir \(Xavfli\)/);
  assert.match(t, /Bugun qarz oshdi: <b>150 000 so'm<\/b>/);
  assert.match(t, /Limitdan oshib yozilgan: 1 ta/);
  assert.match(t, /Vali &lt;aka&gt;/);
  assert.match(t, /ali: 8 nasiya/);
  assert.match(t, /bugun \+3/);
});

test("mijoz statusi va nasiya darvozasi", async () => {
  const { autoStatus, customerStatus, debtGate } = await import("../src/lib/status");
  const now = Date.parse("2026-12-05T10:00:00Z");
  const d = (days: number) => new Date(now - days * 86_400_000).toISOString();
  assert.equal(autoStatus({ balance: 0, last_pay: d(5), first_txn: d(100), pay_count: 3 }, now), "ishonchli");
  assert.equal(autoStatus({ balance: -50_000, last_pay: d(10), first_txn: d(100), pay_count: 2 }, now), "ishonchli");
  assert.equal(autoStatus({ balance: -50_000, last_pay: null, first_txn: d(10), pay_count: 0 }, now), "oddiy");
  assert.equal(autoStatus({ balance: -50_000, last_pay: d(45), first_txn: d(100), pay_count: 5 }, now), "kechiktiradi");
  assert.equal(autoStatus({ balance: -50_000, last_pay: null, first_txn: d(70), pay_count: 0 }, now), "xavfli");
  // qo'lda qo'yilgan status avtomatikdan ustun
  assert.equal(customerStatus({ balance: -50_000, last_pay: null, first_txn: d(70), pay_count: 0, status_override: "ishonchli" }, now), "ishonchli");
  assert.equal(customerStatus({ balance: 0, last_pay: d(1), first_txn: d(9), pay_count: 9, status_override: "mashennik" }, now), "mashennik");
  assert.equal(debtGate("mashennik", "admin"), "block");
  assert.equal(debtGate("nasiya_yoq", "staff"), "block");
  assert.equal(debtGate("nasiya_yoq", "admin"), "confirm_strong");
  assert.equal(debtGate("xavfli", "staff"), "confirm_strong");
  assert.equal(debtGate("kechiktiradi", "staff"), "confirm");
  assert.equal(debtGate("ishonchli", "staff"), "ok");
});

test("mijoz ID formati", async () => {
  const { formatCode } = await import("../src/lib/format");
  assert.equal(formatCode(482913), "482 913");
  assert.equal(formatCode(null), "");
});

test("kassa: savdo = naqd + uzcard + humo + click, kun 0 dan", async () => {
  const { groupFlows, computeDay, emptyDay, ymd, addDays } = await import("../src/lib/kassa");
  const flows = groupFlows([
    { day: "2026-12-05", kind: "debt", method: null, category: null, total: 300_000, cnt: 5 },
    { day: "2026-12-05", kind: "pay", method: "naqd", category: null, total: 200_000, cnt: 2 },
    { day: "2026-12-05", kind: "pay", method: "click", category: null, total: 50_000, cnt: 1 },
    { day: "2026-12-05", kind: "out", method: "naqd", category: "tovar", total: 1_000_000, cnt: 3 },
    { day: "2026-12-05", kind: "out", method: "click", category: "ijara", total: 400_000, cnt: 1 },
    { day: "2026-12-05", kind: "in", method: "naqd", category: null, total: 100_000, cnt: 1 },
    { day: "2026-12-05", kind: "in", method: "click", category: "savdo", total: 120_000, cnt: 3 },
  ]);
  const f = flows.get("2026-12-05")!;
  assert.equal(f.outByCategory.tovar, 1_000_000);
  assert.equal(f.inc.naqd, 100_000); // Click to'lov boshqa kirimga aralashmaydi
  // yopilmagan kun: savdo noma'lum, Click va nasiya ma'lum
  const open = computeDay(f, null);
  assert.equal(open.total, null);
  assert.equal(open.click, 170_000); // 120k Click to'lov + 50k Click orqali nasiya to'lovi
  assert.equal(open.nasiya, 300_000);
  assert.equal(open.repaid, 250_000);
  const r = computeDay(f, { day: "2026-12-05", opening_cash: 0, closing_cash: 2_400_000, humo: 650_000, uzcard: 300_000, click: 0, note: null, closed_by: "ali" });
  // naqd = 2.4m + 1.0m (naqd chiqim) - 0.1m (boshqa kirim) = 3.3m; nasiya to'lovi ayirilmaydi
  assert.equal(r.sales!.naqd, 3_300_000);
  assert.equal(r.sales!.humo, 650_000);
  assert.equal(r.total, 3_300_000 + 650_000 + 300_000 + 170_000); // berilgan nasiya qo'shilmaydi
  assert.deepEqual(r.warnings, []);
  const bad = computeDay(groupFlows([{ day: "2026-12-06", kind: "in", method: "naqd", category: null, total: 500_000, cnt: 1 }]).get("2026-12-06")!, {
    day: "2026-12-06", opening_cash: 0, closing_cash: 100_000, humo: 0, uzcard: 0, click: 0, note: null, closed_by: null,
  });
  assert.equal(bad.warnings.length, 1);
  assert.equal(computeDay(emptyDay("2026-12-07"), null).click, 0);
  assert.equal(ymd(new Date("2026-12-05T20:00:00Z")), "2026-12-06"); // Toshkentda ertasi kun
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

import { parseUtterance, rankCustomers, decide, wordsToNumber, toLatin } from "../src/lib/voice/parse";

test("ovoz: o'zbekcha sonlar", () => {
  assert.equal(wordsToNumber(["ottiz", "ming"]), 30000);
  assert.equal(wordsToNumber(["ikki", "yuz", "ellik", "ming"]), 250000);
  assert.equal(wordsToNumber(["bir", "yarim", "million"]), 1500000);
  assert.equal(wordsToNumber(["bir", "million", "ikki", "yuz", "ming"]), 1200000);
});

test("ovoz: gapni ajratish", () => {
  const p = parseUtterance("Muhammadaziz ishchiga o'ttiz ming so'm yoz, non oldi");
  assert.equal(p.amount, 30000);
  assert.equal(p.type, "debt");
  assert.equal(p.note, "non oldi");
  assert.ok(p.worker);
  assert.equal(parseUtterance("Ismoil 30 000 so'm to'ladi").amount, 30000);
  assert.equal(parseUtterance("Ismoil 1,5 million to'ladi").type, "pay");
  assert.equal(parseUtterance("Ismoil 1,5 million to'ladi").amount, 1500000);
  const g = parseUtterance("Dilshodga qirq besh");
  assert.equal(g.amount, 45000);
  assert.ok(g.amountGuessed);
  assert.equal(toLatin("ўттиз минг"), "o'ttiz ming");
  // turkcha yozilib qolsa ham
  const t = parseUtterance("Muhammedaziz işçiye otuz bin som yaz, ekmek aldı");
  assert.equal(t.amount, 30000);
  assert.equal(t.type, "debt");
  assert.ok(t.worker);
});

test("ovoz: mijozni topish", () => {
  const list = [
    { id: "1", name: "M aziz ishchi" },
    { id: "2", name: "Muxammad ali" },
    { id: "3", name: "Ismoil ishchi" },
    { id: "4", name: "Jasur mebel" },
    { id: "5", name: "Jasur kia" },
  ];
  const pick = (t: string) => {
    const p = parseUtterance(t);
    return decide(rankCustomers(p.tokens, p.worker, list));
  };
  assert.equal(pick("Muhammadaziz ishchiga o'ttiz ming yoz").auto?.id, "1");
  assert.equal(pick("Мухаммадазиз ишчига ўттиз минг").auto?.id, "1");
  assert.equal(pick("Ismoil ishchiga ellik ming").auto?.id, "3");
  assert.equal(pick("Jasur kiyaga yuz ming").auto?.id, "5");
  const j = pick("Jasurga yuz ming");
  assert.equal(j.auto, null);
  assert.ok(j.choices.length >= 2);
});
