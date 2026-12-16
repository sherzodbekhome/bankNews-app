import type { CurrencyCode } from "@/lib/config";

// backend/banks_data.json shakli (GitHub Action kuniga 3 marta yozadi)
export type BankCurrency = "USD" | "EUR" | "RUB";
export const BANK_CURRENCIES: readonly BankCurrency[] = ["USD", "EUR", "RUB"];

export type MetalCode = "XAU" | "XAG" | "XPT" | "XPD";
export const METAL_CODES: readonly MetalCode[] = ["XAU", "XAG", "XPT", "XPD"];

export type BankRate = { name: string; buy: number; sell: number; spread: number };

export type HistoryPoint = { date: string } & Partial<Record<BankCurrency, number>>;

export type MetalQuote = { usd: number; change: number };

export type BanksData = {
  ok: boolean;
  data: Partial<Record<BankCurrency, BankRate[]>>;
  cbu: Partial<Record<BankCurrency, number>>;
  source: string;
  updated: string | null;
  history: HistoryPoint[];
  metals: Partial<Record<MetalCode, MetalQuote>>;
  metals_updated: string | null;
};

// Markaziy bank kursi: 1 birlik necha so'm va kechagiga nisbatan o'zgarish
export type CbuRate = { code: CurrencyCode; rate: number; diff: number; diffPct: number; date?: string };
export type CbuRates = Partial<Record<CurrencyCode, CbuRate>>;

// Bank sahifasi uchun: bitta bankning barcha valyutalardagi kurslari
export type BankSummary = {
  slug: string;
  name: string;
  rates: Partial<Record<BankCurrency, BankRate>>;
};

export function isBankCurrency(code: string): code is BankCurrency {
  return (BANK_CURRENCIES as readonly string[]).includes(code);
}

export const EMPTY_BANKS_DATA: BanksData = {
  ok: false,
  data: {},
  cbu: {},
  source: "",
  updated: null,
  history: [],
  metals: {},
  metals_updated: null,
};
