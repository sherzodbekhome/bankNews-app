import { describe, expect, it } from "vitest";
import { bankSlug } from "./slug";
import {
  bestBuy,
  bestSell,
  cbuDateToIso,
  cbuFromBanksData,
  findBank,
  historySeries,
  listBanks,
  matchesQuery,
  mergeBanksData,
  normalizeBanksData,
  parseCbuResponse,
  seriesStats,
} from "./derive";

describe("bankSlug", () => {
  it("apostrofning barcha ko'rinishlari olib tashlanadi", () => {
    expect(bankSlug("O'zsanoatqurilishbank")).toBe("ozsanoatqurilishbank");
    expect(bankSlug("O‘zsanoatqurilishbank")).toBe("ozsanoatqurilishbank");
    expect(bankSlug("Oʻzsanoatqurilishbank")).toBe("ozsanoatqurilishbank");
    expect(bankSlug("O’zbekiston Milliy banki")).toBe("ozbekiston-milliy-banki");
  });

  it("lotin, kichik harf, chiziqcha", () => {
    expect(bankSlug("Kapitalbank")).toBe("kapitalbank");
    expect(bankSlug("Ipak Yuli Bank")).toBe("ipak-yuli-bank");
    expect(bankSlug("KDB Bank Uzbekiston")).toBe("kdb-bank-uzbekiston");
    expect(bankSlug("  APEXBANK  ")).toBe("apexbank");
    expect(bankSlug("Bank (A.O.)")).toBe("bank-a-o");
  });

  it("kirill nom transliteratsiya qilinadi", () => {
    expect(bankSlug("Ипотека банк")).toBe("ipoteka-bank");
  });
});

const RAW = {
  ok: true,
  source: "bank.uz",
  updated: "2026-12-14T20:11:08Z",
  data: {
    USD: [
      { name: "A Bank", buy: 12000, sell: 12100, spread: 100 },
      { name: "O‘zsanoatqurilishbank", buy: 12050, sell: 12090, spread: 40 },
      { name: "Broken", buy: "x", sell: null },
    ],
    EUR: [{ name: "A Bank", buy: 13000, sell: 13300, spread: 300 }],
  },
  cbu: { USD: 12198.58, EUR: 13120.79, RUB: 0 },
  history: [
    { date: "2026-12-14", USD: 12198.58, EUR: 13120.79 },
    { date: "2026-12-13", USD: 12185.77, EUR: 13141.13 },
  ],
  metals: { XAU: { usd: 3870.1, change: 0.44 }, XAG: { usd: -1 } },
};

describe("normalizeBanksData", () => {
  const data = normalizeBanksData(RAW)!;

  it("noto'g'ri qatorlar va qiymatlar tashlanadi", () => {
    expect(data.data.USD).toHaveLength(2);
    expect(data.cbu.RUB).toBeUndefined();
    expect(Object.keys(data.metals)).toEqual(["XAU"]);
  });

  it("tarix sana bo'yicha tartiblanadi", () => {
    expect(data.history.map((p) => p.date)).toEqual(["2026-12-13", "2026-12-14"]);
  });

  it("bo'sh yoki noto'g'ri JSON → null", () => {
    expect(normalizeBanksData(null)).toBeNull();
    expect(normalizeBanksData({ data: {} })).toBeNull();
  });

  it("MB o'zgarishi oldingi kunga nisbatan", () => {
    const cbu = cbuFromBanksData(data);
    expect(cbu.USD?.diff).toBe(12.81);
    expect(cbu.EUR?.diff).toBe(-20.34);
    expect(cbu.USD?.date).toBe("2026-12-14");
  });

  it("eng foydali kurslar", () => {
    expect(bestBuy(data.data.USD)?.name).toBe("O‘zsanoatqurilishbank");
    expect(bestSell(data.data.USD)?.sell).toBe(12090);
    expect(bestBuy([])).toBeNull();
    expect(bestSell(undefined)).toBeNull();
  });

  it("banklar ro'yxati slug bilan, har bank bir marta", () => {
    const banks = listBanks(data);
    expect(banks.map((b) => b.slug)).toEqual(["a-bank", "ozsanoatqurilishbank"]);
    expect(Object.keys(banks[0].rates)).toEqual(["USD", "EUR"]);
    expect(findBank(data, "ozsanoatqurilishbank")?.rates.USD?.buy).toBe(12050);
    expect(findBank(data, "nope")).toBeNull();
  });

  it("tarix seriyasi va statistikasi", () => {
    const series = historySeries(data.history, "USD");
    expect(series).toHaveLength(2);
    const stats = seriesStats(series)!;
    expect(stats.max).toBe(12198.58);
    expect(stats.change).toBeCloseTo(12.81, 6);
    expect(seriesStats(series.slice(0, 1))).toBeNull();
  });

  it("yangi faylda metallar bo'lmasa build qiymati qoladi", () => {
    const fresh = { ...data, metals: {}, metals_updated: null };
    const merged = mergeBanksData(fresh, data);
    expect(merged.metals.XAU?.usd).toBe(3870.1);
  });
});

describe("MB javobi", () => {
  it("nominal bo'yicha 1 birlik narxi va sana", () => {
    const rates = parseCbuResponse([
      { Ccy: "USD", Rate: "12198.58", Diff: "12.81", Nominal: "1", Date: "15.12.2026" },
      { Ccy: "JPY", Rate: "7534", Diff: "-17", Nominal: "100", Date: "15.12.2026" },
      { Ccy: "XXX", Rate: "1" },
    ]);
    expect(rates.USD?.rate).toBe(12198.58);
    expect(rates.USD?.date).toBe("2026-12-15");
    expect(rates.JPY?.rate).toBe(75.34);
    expect(rates.JPY?.diff).toBe(-0.17);
    expect(Object.keys(rates)).toEqual(["USD", "JPY"]);
    expect(parseCbuResponse({})).toEqual({});
  });

  it("sana formati", () => {
    expect(cbuDateToIso("01.02.2026")).toBe("2026-02-01");
    expect(cbuDateToIso("bad")).toBeUndefined();
  });
});

describe("qidiruv", () => {
  it("apostrof va registrga qaramaydi", () => {
    expect(matchesQuery("O‘zsanoatqurilishbank", "ozsanoat")).toBe(true);
    expect(matchesQuery("Ipak Yuli Bank", "IPAK yuli")).toBe(true);
    expect(matchesQuery("Kapitalbank", "hamkor")).toBe(false);
    expect(matchesQuery("Kapitalbank", "")).toBe(true);
  });
});

describe("sana formati", () => {
  it("Toshkent vaqti (UTC+5), Intl siz", async () => {
    const { formatStamp, formatShortDate } = await import("./dates");
    expect(formatStamp("2026-12-14T20:11:08Z")).toBe("15.12.2026, 01:11");
    expect(formatStamp("2026-12-14T20:11:08Z", false)).toBe("15.12.2026");
    expect(formatStamp("2026-12-15")).toBe("15.12.2026");
    expect(formatStamp(null)).toBe("—");
    expect(formatStamp("bad")).toBe("—");
    expect(formatShortDate("2026-12-14")).toBe("14.12");
  });
});

describe("nisbiy vaqt", () => {
  it("lug'at shablonlari bilan", async () => {
    const { relativeTime } = await import("./dates");
    const labels = { justNow: "hozir", minutesAgo: "{n} daq", hoursAgo: "{n} soat", daysAgo: "{n} kun" };
    const now = Date.parse("2026-12-15T10:00:00Z");
    expect(relativeTime("2026-12-15T09:59:40Z", now, labels)).toBe("hozir");
    expect(relativeTime("2026-12-15T09:15:00Z", now, labels)).toBe("45 daq");
    expect(relativeTime("2026-12-15T00:00:00Z", now, labels)).toBe("10 soat");
    expect(relativeTime("2026-12-12T10:00:00Z", now, labels)).toBe("3 kun");
  });
});

describe("saralash", () => {
  it("bo'sh qiymatlar har doim oxirida", async () => {
    const { sortBy } = await import("./sort");
    const rows = [{ v: 3 }, { v: 0 }, { v: 1 }, { v: 2 }];
    expect(sortBy(rows, (r) => r.v, "asc").map((r) => r.v)).toEqual([1, 2, 3, 0]);
    expect(sortBy(rows, (r) => r.v, "desc").map((r) => r.v)).toEqual([3, 2, 1, 0]);
    expect(sortBy([{ n: "b" }, { n: "a" }], (r) => r.n, "asc").map((r) => r.n)).toEqual(["a", "b"]);
  });
});
