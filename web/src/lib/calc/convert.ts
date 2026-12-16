// Valyuta konvertatsiyasi (frontend/calc-core.js bilan bir xil).
// rateOf(code) → 1 birlik necha so'm (yoki null). UZS har doim 1.

export type RateOf = (code: string) => number | null | undefined;

const positive = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

export function toUZS(amount: number, code: string, rateOf: RateOf): number | null {
  if (!Number.isFinite(amount)) return null;
  if (code === "UZS") return amount;
  const rate = rateOf(code);
  return positive(rate) ? amount * rate : null;
}

export function fromUZS(amountUZS: number, code: string, rateOf: RateOf): number | null {
  if (!Number.isFinite(amountUZS)) return null;
  if (code === "UZS") return amountUZS;
  const rate = rateOf(code);
  return positive(rate) ? amountUZS / rate : null;
}

export function convert(amount: number, from: string, to: string, rateOf: RateOf): number | null {
  if (from === to) return Number.isFinite(amount) ? amount : null;
  const uzs = toUZS(amount, from, rateOf);
  return uzs === null ? null : fromUZS(uzs, to, rateOf);
}

// Troy unsiya → gramm (metallar narxi unsiyada beriladi)
export const TROY_OUNCE_G = 31.1035;

export function ozToGram(usdPerOz: number): number {
  return usdPerOz / TROY_OUNCE_G;
}

// Foydalanuvchi "1 200 000" yoki "1,5" yozsa ham son sifatida o'qiladi
export function parseAmount(raw: string): number {
  const cleaned = raw.replace(/[\s  ]/g, "").replace(",", ".");
  if (!cleaned) return Number.NaN;
  return Number(cleaned);
}
