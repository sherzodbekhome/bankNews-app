import { CURRENCIES, type CurrencyCode } from "@/lib/config";
import { bankSlug } from "./slug";
import {
  BANK_CURRENCIES,
  METAL_CODES,
  type BankCurrency,
  type BankRate,
  type BankSummary,
  type BanksData,
  type CbuRates,
  type HistoryPoint,
  type MetalCode,
  type MetalQuote,
} from "./types";

// Sof funksiyalar: tarmoqqa ham, brauzerga ham bog'liq emas — shuning uchun testlanadi va build'da ham ishlaydi.

const positive = (value: unknown): number | null => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

const round2 = (value: number) => Math.round(value * 100) / 100;

function cleanBankRates(list: unknown): BankRate[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const row = item as Partial<BankRate> | null;
    const name = typeof row?.name === "string" ? row.name.trim() : "";
    const buy = positive(row?.buy);
    const sell = positive(row?.sell);
    // Bitta tomoni bo'lmagan bank ham ko'rsatiladi, lekin ikkalasi yo'q bo'lsa — ma'nosiz qator
    if (!name || (buy === null && sell === null)) return [];
    return [{ name, buy: buy ?? 0, sell: sell ?? 0, spread: buy && sell ? sell - buy : 0 }];
  });
}

// Tashqi JSON ga ko'r-ko'rona ishonmaymiz: noto'g'ri yoki bo'sh maydonlar tashlab yuboriladi
export function normalizeBanksData(raw: unknown): BanksData | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  const rawData = (source.data ?? {}) as Record<string, unknown>;
  const data: BanksData["data"] = {};
  for (const code of BANK_CURRENCIES) {
    const rates = cleanBankRates(rawData[code]);
    if (rates.length) data[code] = rates;
  }
  const rawCbu = (source.cbu ?? {}) as Record<string, unknown>;
  const cbu: BanksData["cbu"] = {};
  for (const code of BANK_CURRENCIES) {
    const rate = positive(rawCbu[code]);
    if (rate) cbu[code] = rate;
  }
  const history: HistoryPoint[] = Array.isArray(source.history)
    ? source.history.flatMap((item) => {
        const point = item as Record<string, unknown> | null;
        if (!point || typeof point.date !== "string") return [];
        const clean: HistoryPoint = { date: point.date };
        for (const code of BANK_CURRENCIES) {
          const value = positive(point[code]);
          if (value) clean[code] = value;
        }
        return [clean];
      })
    : [];
  history.sort((a, b) => a.date.localeCompare(b.date));
  const rawMetals = (source.metals ?? {}) as Record<string, Partial<MetalQuote> | undefined>;
  const metals: BanksData["metals"] = {};
  for (const code of METAL_CODES) {
    const usd = positive(rawMetals[code]?.usd);
    if (usd) metals[code] = { usd, change: Number(rawMetals[code]?.change) || 0 };
  }
  if (!Object.keys(data).length && !Object.keys(cbu).length) return null;
  return {
    ok: source.ok !== false,
    data,
    cbu,
    source: typeof source.source === "string" ? source.source : "",
    updated: typeof source.updated === "string" ? source.updated : null,
    history,
    metals,
    metals_updated: typeof source.metals_updated === "string" ? source.metals_updated : null,
  };
}

// Brauzerda yangi fayl kelganda: metallar bo'sh bo'lsa eski (build) qiymati qoladi
export function mergeBanksData(fresh: BanksData, fallback: BanksData): BanksData {
  const hasMetals = Object.keys(fresh.metals).length > 0;
  return {
    ...fresh,
    metals: hasMetals ? fresh.metals : fallback.metals,
    metals_updated: hasMetals ? fresh.metals_updated : fallback.metals_updated,
    history: fresh.history.length ? fresh.history : fallback.history,
  };
}

// MB kursi banks_data dan (USD/EUR/RUB): o'zgarish tarixdagi oldingi kunga nisbatan (mobil ilova bilan bir xil)
export function cbuFromBanksData(data: BanksData): CbuRates {
  const result: CbuRates = {};
  for (const code of BANK_CURRENCIES) {
    const rate = data.cbu[code];
    if (!rate) continue;
    const points = data.history.filter((point) => point[code]);
    const previous = points.length >= 2 ? (points[points.length - 2][code] as number) : 0;
    const diff = previous > 0 ? round2(rate - previous) : 0;
    result[code] = {
      code,
      rate,
      diff,
      diffPct: previous > 0 ? round2((diff / previous) * 100) : 0,
      date: points.at(-1)?.date,
    };
  }
  return result;
}

type CbuApiItem = { Ccy?: string; Rate?: string; Diff?: string; Nominal?: string; Date?: string };

// cbu.uz javobi: Rate — "Nominal" birlik uchun; sayt doim 1 birlik narxini ko'rsatadi
export function parseCbuResponse(raw: unknown): CbuRates {
  const result: CbuRates = {};
  if (!Array.isArray(raw)) return result;
  for (const code of CURRENCIES) {
    const item = (raw as CbuApiItem[]).find((entry) => entry?.Ccy === code);
    const nominal = positive(item?.Nominal) ?? 1;
    const rate = positive(item?.Rate);
    if (!rate) continue;
    const perUnit = rate / nominal;
    const diff = (Number(item?.Diff) || 0) / nominal;
    const previous = perUnit - diff;
    result[code] = {
      code,
      rate: perUnit,
      diff: round2(diff),
      diffPct: previous > 0 ? round2((diff / previous) * 100) : 0,
      date: cbuDateToIso(item?.Date),
    };
  }
  return result;
}

// "15.12.2026" → "2026-12-15"
export function cbuDateToIso(value: string | undefined): string | undefined {
  const match = value?.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : undefined;
}

// Siz valyutani SOTSANGIZ — bank eng qimmat sotib oladigani (buy max) foydali;
// siz SOTIB OLSANGIZ — bank eng arzon sotadigani (sell min) foydali.
export function bestBuy(rates: BankRate[] | undefined): BankRate | null {
  const list = (rates ?? []).filter((rate) => rate.buy > 0);
  return list.length ? list.reduce((best, rate) => (rate.buy > best.buy ? rate : best)) : null;
}

export function bestSell(rates: BankRate[] | undefined): BankRate | null {
  const list = (rates ?? []).filter((rate) => rate.sell > 0);
  return list.length ? list.reduce((best, rate) => (rate.sell < best.sell ? rate : best)) : null;
}

export function averageOf(values: number[]): number | null {
  const list = values.filter((value) => Number.isFinite(value) && value > 0);
  return list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : null;
}

// Barcha banklar (har biri bir marta), nomi bo'yicha alifbo tartibida
export function listBanks(data: BanksData): BankSummary[] {
  const map = new Map<string, BankSummary>();
  for (const code of BANK_CURRENCIES) {
    for (const rate of data.data[code] ?? []) {
      const slug = bankSlug(rate.name);
      if (!slug) continue;
      const entry = map.get(slug) ?? { slug, name: rate.name, rates: {} };
      entry.rates[code] = rate;
      map.set(slug, entry);
    }
  }
  return [...map.values()].sort((a, b) => a.slug.localeCompare(b.slug));
}

export function findBank(data: BanksData, slug: string): BankSummary | null {
  return listBanks(data).find((bank) => bank.slug === slug) ?? null;
}

export type SeriesPoint = { date: string; value: number };

export function historySeries(history: HistoryPoint[], code: BankCurrency): SeriesPoint[] {
  return history.flatMap((point) => (point[code] ? [{ date: point.date, value: point[code] as number }] : []));
}

export type SeriesStats = { first: number; last: number; min: number; max: number; change: number; changePct: number };

export function seriesStats(series: SeriesPoint[]): SeriesStats | null {
  if (series.length < 2) return null;
  const values = series.map((point) => point.value);
  const first = values[0];
  const last = values[values.length - 1];
  return {
    first,
    last,
    min: Math.min(...values),
    max: Math.max(...values),
    change: last - first,
    changePct: ((last - first) / first) * 100,
  };
}

// Bank nomlari bo'yicha qidiruv: apostrof va katta-kichik harf farqi e'tiborsiz
export function matchesQuery(name: string, query: string): boolean {
  const needle = bankSlug(query).replace(/-/g, "");
  if (!needle) return true;
  return bankSlug(name).replace(/-/g, "").includes(needle);
}

export function metalCodes(data: BanksData): MetalCode[] {
  return METAL_CODES.filter((code) => data.metals[code]);
}

export function isCurrencyCode(value: string): value is CurrencyCode {
  return (CURRENCIES as readonly string[]).includes(value);
}

// Konvertor uchun: kod → 1 birlik so'mda (MB kursi)
export function cbuRateOf(rates: CbuRates) {
  return (code: string) => (isCurrencyCode(code) ? (rates[code]?.rate ?? null) : null);
}

export type { BankCurrency };
