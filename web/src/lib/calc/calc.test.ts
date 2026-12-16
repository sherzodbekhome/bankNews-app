import { describe, expect, it } from "vitest";
import { compareLoans, loanAnnuity, loanDifferential } from "./loan";
import { compareDeposits, deposit } from "./deposit";
import { salaryGrossFromNet, salaryNet, TAX_CONFIG } from "./salary";
import { convert, ozToGram, parseAmount } from "./convert";

// frontend/tests/calc.test.js dagi misollar — ikkala ilova bir xil raqam chiqarishini kafolatlaydi
const near = (actual: number | undefined, expected: number, eps = 0.01) => {
  expect(actual).toBeDefined();
  expect(Math.abs((actual as number) - expected)).toBeLessThanOrEqual(eps);
};

describe("kredit", () => {
  it("annuitet: 50 mln, 36 oy, 24%", () => {
    const result = loanAnnuity({ principal: 50e6, months: 36, annualRate: 24 })!;
    near(result.monthly, 1961642.66, 0.5);
    near(result.total, result.monthly * 36, 1);
    near(result.interest, result.total - 50e6, 1e-6);
    expect(result.schedule).toHaveLength(36);
    near(result.schedule.at(-1)!.balance, 0, 1e-6);
  });

  it("0% muddatli to'lov ruxsat etiladi", () => {
    const annuity = loanAnnuity({ principal: 12e6, months: 12, annualRate: 0 })!;
    expect(annuity.monthly).toBe(1e6);
    expect(annuity.interest).toBe(0);
    const differential = loanDifferential({ principal: 12e6, months: 12, annualRate: 0 })!;
    expect(differential.first).toBe(1e6);
    expect(differential.interest).toBe(0);
  });

  it("kasr yoki noto'g'ri qiymatlar rad etiladi", () => {
    expect(loanAnnuity({ principal: 1e6, months: 12.5, annualRate: 20 })).toBeNull();
    expect(loanAnnuity({ principal: 1e6, months: 0, annualRate: 20 })).toBeNull();
    expect(loanAnnuity({ principal: 0, months: 12, annualRate: 20 })).toBeNull();
    expect(loanAnnuity({ principal: 1e6, months: 12, annualRate: -1 })).toBeNull();
    expect(loanAnnuity({ principal: Number.NaN, months: 12, annualRate: 20 })).toBeNull();
    expect(loanDifferential({ principal: 1e6, months: 6.2, annualRate: 20 })).toBeNull();
  });

  it("differensial: to'lov kamayadi, foiz annuitetdan kam", () => {
    const differential = loanDifferential({ principal: 12e6, months: 12, annualRate: 24 })!;
    const annuity = loanAnnuity({ principal: 12e6, months: 12, annualRate: 24 })!;
    near(differential.first, 1e6 + 12e6 * 0.02, 1e-6);
    near(differential.last, 1e6 + 1e6 * 0.02, 1e-6);
    near(differential.interest, (12e6 * 0.02 * 13) / 2, 1e-6);
    expect(differential.interest).toBeLessThan(annuity.interest);
    near(differential.schedule.at(-1)!.balance, 0, 1e-6);
  });

  it("stavkalarni solishtirish: limitdan oshgan bank chiqariladi", () => {
    const banks = [
      { name: "X", rate: 28, max: 1e8 },
      { name: "Y", rate: 22, max: 1e7 },
      { name: "Z", rate: 24, max: 1e9 },
    ];
    const list = compareLoans(5e7, 36, banks);
    expect(list.map((b) => b.name)).toEqual(["Z", "X"]);
    near(list[0].monthly, loanAnnuity({ principal: 5e7, months: 36, annualRate: 24 })!.monthly, 1e-9);
  });
});

describe("depozit", () => {
  it("oylik kapitalizatsiya va samarali yillik foiz", () => {
    const result = deposit({ principal: 10e6, months: 12, annualRate: 22, capitalize: true })!;
    near(result.total, 10e6 * Math.pow(1 + 0.22 / 12, 12), 1e-6);
    near(result.effectiveAnnual * 100, 24.36, 0.01);
  });

  it("24 oy: samarali YILLIK foiz, jami o'sish emas", () => {
    const result = deposit({ principal: 10e6, months: 24, annualRate: 22 })!;
    near((result.total / 10e6 - 1) * 100, 54.7, 0.1);
    near(result.effectiveAnnual * 100, 24.36, 0.01);
  });

  it("kapitalizatsiyasiz oddiy foiz", () => {
    const result = deposit({ principal: 10e6, months: 6, annualRate: 24, capitalize: false })!;
    near(result.total, 11.2e6, 1e-6);
    near(result.profit, 1.2e6, 1e-6);
    const year = deposit({ principal: 10e6, months: 12, annualRate: 24, capitalize: false })!;
    near(year.effectiveAnnual * 100, 24, 1e-9);
  });

  it("solishtirish kalkulyator bilan bir xil natija beradi", () => {
    const banks = [
      { name: "A", rate: 22, min: 0 },
      { name: "B", rate: 25, min: 0 },
    ];
    for (const capitalize of [true, false]) {
      const list = compareDeposits(10e6, 18, banks, capitalize);
      expect(list[0].name).toBe("B");
      for (const bank of list) {
        const single = deposit({ principal: 10e6, months: 18, annualRate: bank.rate, capitalize })!;
        near(bank.profit, single.profit, 1e-9);
      }
    }
  });
});

describe("maosh", () => {
  it("12% soliq, INPS 0,1% soliq ichida, netto = 88%", () => {
    const result = salaryNet(5e6)!;
    near(result.incomeTax, 600000, 1e-6);
    near(result.inpsPart, 5000, 1e-6);
    near(result.budgetPart, 595000, 1e-6);
    near(result.net, 4.4e6, 1e-6);
    expect(result.belowMinWage).toBe(false);
    expect(salaryNet(1e6)!.belowMinWage).toBe(true);
    expect(salaryNet(0)).toBeNull();
  });

  it("teskari hisob: nettodan bruttoga", () => {
    near(salaryGrossFromNet(4.4e6)!, 5e6, 1e-6);
    expect(salaryGrossFromNet(-1)).toBeNull();
  });

  it("soliq sozlamasi sanalangan va o'zgarmas", () => {
    expect(TAX_CONFIG.asOf).toBeTruthy();
    expect(TAX_CONFIG.ndfl).toBe(0.12);
    expect(Object.isFrozen(TAX_CONFIG)).toBe(true);
  });
});

describe("konvertatsiya", () => {
  const rates: Record<string, number> = { USD: 12000, EUR: 13000, BTC: 12000 * 90000 };
  const rateOf = (code: string) => rates[code] ?? null;

  it("so'm va valyutalar orasida", () => {
    expect(convert(100, "USD", "UZS", rateOf)).toBe(1.2e6);
    near(convert(1.3e6, "UZS", "EUR", rateOf)!, 100, 1e-9);
    near(convert(130, "EUR", "USD", rateOf)!, 140.8333, 1e-4);
    near(convert(1, "BTC", "USD", rateOf)!, 90000, 1e-6);
    expect(convert(5, "USD", "USD", rateOf)).toBe(5);
    expect(convert(5, "XXX", "UZS", rateOf)).toBeNull();
    expect(convert(5, "USD", "XXX", rateOf)).toBeNull();
  });

  it("troy unsiya → gramm", () => {
    near(ozToGram(3110.35), 100, 1e-9);
  });

  it("foydalanuvchi kiritgan summani o'qish", () => {
    expect(parseAmount("1 200 000")).toBe(1200000);
    expect(parseAmount("1,5")).toBe(1.5);
    expect(parseAmount("")).toBeNaN();
    expect(parseAmount("abc")).toBeNaN();
  });
});
