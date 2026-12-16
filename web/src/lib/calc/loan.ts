// Kredit formulalari — frontend/calc-core.js dan aynan ko'chirilgan (mobil ilova bilan bir xil natija berishi uchun).

export type LoanInput = { principal: number; months: number; annualRate: number };

export type LoanRow = { month: number; payment: number; principal: number; interest: number; balance: number };

export type LoanResult = {
  type: "annuity" | "differential";
  monthly: number;
  first: number;
  last: number;
  total: number;
  interest: number;
  schedule: LoanRow[];
};

export const MAX_TERM_MONTHS = 600;
export const MAX_ANNUAL_RATE = 300;

export const isPositive = (value: number) => Number.isFinite(value) && value > 0;
export const isNonNegative = (value: number) => Number.isFinite(value) && value >= 0;

// Muddat faqat butun oy: 12.5 oylik grafik ma'nosiz
export function validTerm(months: number, max = MAX_TERM_MONTHS): boolean {
  return Number.isInteger(months) && months > 0 && months <= max;
}

function validLoan({ principal, months, annualRate }: LoanInput): boolean {
  return isPositive(principal) && validTerm(months) && isNonNegative(annualRate) && annualRate <= MAX_ANNUAL_RATE;
}

function total(schedule: LoanRow[]): number {
  return schedule.reduce((sum, row) => sum + row.payment, 0);
}

// Annuitet: har oy bir xil to'lov. 0% (muddatli to'lov) — oddiy bo'lish.
export function loanAnnuity(input: LoanInput): LoanResult | null {
  if (!validLoan(input)) return null;
  const { principal, months, annualRate } = input;
  const rate = annualRate / 100 / 12;
  const monthly = rate === 0 ? principal / months : (principal * rate) / (1 - Math.pow(1 + rate, -months));
  if (!Number.isFinite(monthly)) return null;
  const schedule: LoanRow[] = [];
  let balance = principal;
  for (let month = 1; month <= months; month++) {
    const interest = balance * rate;
    // Oxirgi oyda yaxlitlash qoldig'i qolmasligi uchun qarz to'liq yopiladi
    const principalPart = month === months ? balance : monthly - interest;
    balance = Math.max(0, balance - principalPart);
    schedule.push({ month, payment: principalPart + interest, principal: principalPart, interest, balance });
  }
  const sum = total(schedule);
  return { type: "annuity", monthly, first: monthly, last: monthly, total: sum, interest: sum - principal, schedule };
}

// Differensial: asosiy qarz teng bo'linadi, foiz qoldiqqa — to'lov kamayib boradi
export function loanDifferential(input: LoanInput): LoanResult | null {
  if (!validLoan(input)) return null;
  const { principal, months, annualRate } = input;
  const rate = annualRate / 100 / 12;
  const base = principal / months;
  const schedule: LoanRow[] = [];
  let balance = principal;
  for (let month = 1; month <= months; month++) {
    const interest = balance * rate;
    const principalPart = month === months ? balance : base;
    balance = Math.max(0, balance - principalPart);
    schedule.push({ month, payment: principalPart + interest, principal: principalPart, interest, balance });
  }
  const sum = total(schedule);
  return {
    type: "differential",
    monthly: schedule[0].payment,
    first: schedule[0].payment,
    last: schedule[months - 1].payment,
    total: sum,
    interest: sum - principal,
    schedule,
  };
}

// Banklar kredit stavkalarini solishtirish: limitdan oshgan bank chiqariladi, oylik to'lov bo'yicha saralanadi
export function compareLoans<T extends { rate: number; max?: number | null }>(
  amount: number,
  months: number,
  banks: T[],
): (T & { monthly: number; total: number; overpay: number })[] {
  if (!isPositive(amount) || !validTerm(months)) return [];
  return banks
    .filter((bank) => !bank.max || amount <= bank.max)
    .flatMap((bank) => {
      const result = loanAnnuity({ principal: amount, months, annualRate: bank.rate });
      return result ? [{ ...bank, monthly: result.monthly, total: result.total, overpay: result.interest }] : [];
    })
    .sort((a, b) => a.monthly - b.monthly);
}
