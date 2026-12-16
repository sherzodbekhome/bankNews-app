// Maosh kalkulyatori. Soliq stavkalari bitta joyda va sanasi bilan — qonun o'zgarsa faqat shu yer yangilanadi.
// Qiymatlar frontend/calc-core.js dagi TAX_CONFIG bilan bir xil.
export const TAX_CONFIG = Object.freeze({
  asOf: "2026",
  // Jismoniy shaxslar daromad solig'i (2019 yildan beri 12%)
  ndfl: 0.12,
  // INPS 0,1% — 12% soliqning ICHIDAN ajratiladi, ustiga qo'shilmaydi: qo'lga tegadigan = 88%
  inps: 0.001,
  // Eng kam ish haqi (gov.uz, 2026-09-01 dan). Yangi farmon chiqsa yangilang.
  minWage: 1_360_000,
  minWageAsOf: "2026-09-01",
  // Kunlik maosh uchun taxminiy ish kunlari soni
  workDaysPerMonth: 21,
});

export type TaxConfig = typeof TAX_CONFIG;

export type SalaryResult = {
  gross: number;
  incomeTax: number; // jami ushlanadigan soliq (12%)
  inpsPart: number; // shundan INPS hisobvarag'iga (0,1%)
  budgetPart: number; // shundan byudjetga (11,9%)
  net: number; // qo'lga tegadigan (88%)
  belowMinWage: boolean;
  perDay: number;
  yearly: number;
};

export function salaryNet(gross: number, config: TaxConfig = TAX_CONFIG): SalaryResult | null {
  if (!Number.isFinite(gross) || gross <= 0) return null;
  const incomeTax = gross * config.ndfl;
  const inpsPart = gross * config.inps;
  const net = gross - incomeTax;
  return {
    gross,
    incomeTax,
    inpsPart,
    budgetPart: incomeTax - inpsPart,
    net,
    belowMinWage: gross < config.minWage,
    perDay: net / config.workDaysPerMonth,
    yearly: net * 12,
  };
}

// Teskari hisob: qo'lga N so'm tegishi uchun hisoblanadigan (brutto) maosh
export function salaryGrossFromNet(net: number, config: TaxConfig = TAX_CONFIG): number | null {
  if (!Number.isFinite(net) || net <= 0) return null;
  return net / (1 - config.ndfl);
}
