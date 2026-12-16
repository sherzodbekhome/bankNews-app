import { isNonNegative, isPositive, MAX_ANNUAL_RATE, validTerm } from "./loan";

// Depozit formulasi — frontend/calc-core.js bilan bir xil.
// capitalize=true: foiz har oy summaga qo'shiladi (murakkab foiz); false: faqat boshlang'ich summaga.
// effectiveAnnual — haqiqiy yillik daromadlilik (A/P)^(12/n) − 1: 24 oylik jami o'sishni "yillik" deb ko'rsatmaslik uchun.

export type DepositInput = { principal: number; months: number; annualRate: number; capitalize?: boolean };

export type DepositResult = { total: number; profit: number; effectiveAnnual: number; capitalize: boolean };

export function deposit({ principal, months, annualRate, capitalize = true }: DepositInput): DepositResult | null {
  if (!isPositive(principal) || !validTerm(months) || !isNonNegative(annualRate) || annualRate > MAX_ANNUAL_RATE) return null;
  const rate = annualRate / 100 / 12;
  const total = capitalize ? principal * Math.pow(1 + rate, months) : principal * (1 + rate * months);
  if (!Number.isFinite(total)) return null;
  const effectiveAnnual = Math.pow(total / principal, 12 / months) - 1;
  return { total, profit: total - principal, effectiveAnnual, capitalize };
}

// Bank depozitlarini solishtirish — xuddi shu formula, natija kalkulyator bilan bir xil chiqadi
export function compareDeposits<T extends { rate: number; min?: number | null }>(
  amount: number,
  months: number,
  banks: T[],
  capitalize = true,
): (T & { profit: number; total: number; effectiveAnnual: number; minOk: boolean })[] {
  if (!isPositive(amount) || !validTerm(months)) return [];
  return banks
    .flatMap((bank) => {
      const result = deposit({ principal: amount, months, annualRate: bank.rate, capitalize });
      return result
        ? [{ ...bank, profit: result.profit, total: result.total, effectiveAnnual: result.effectiveAnnual, minOk: amount >= (bank.min || 0) }]
        : [];
    })
    .sort((a, b) => b.profit - a.profit);
}
