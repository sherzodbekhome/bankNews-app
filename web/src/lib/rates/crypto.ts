"use client";

import { apiFetch } from "@/lib/api";
import { fetchJson } from "./client";

// Kripto narxlari: mobil ilova bilan bir xil tartib (frontend/app.js "KRIPTO" bo'limi):
//  1) CoinGecko /coins/markets — nom, rasm, bozor qiymati bor
//  2) o'z backendimiz /api/crypto/top (CoinGecko keshi)
//  3) Binance — oz sonli koin, oxirgi chora
export type CryptoSource = "CoinGecko" | "BankNews" | "Binance";

export type CryptoCoin = {
  id: string;
  symbol: string;
  name: string;
  image: string;
  rank: number;
  usd: number;
  change: number;
  marketCap: number;
  volume: number;
};

export type CryptoResult = { coins: CryptoCoin[]; source: CryptoSource; fetchedAt: number };

const TOP_N = 100;

const num = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

// Bir xil belgili koinlardan reytingi yuqorisi qoladi
function uniqueBySymbol(coins: CryptoCoin[]): CryptoCoin[] {
  const seen = new Set<string>();
  return coins
    .filter((coin) => coin.symbol && coin.usd > 0)
    .sort((a, b) => a.rank - b.rank)
    .filter((coin) => (seen.has(coin.symbol) ? false : (seen.add(coin.symbol), true)));
}

type GeckoCoin = Record<string, unknown>;

async function fromCoinGecko(): Promise<CryptoCoin[]> {
  const list = (await fetchJson(
    `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${TOP_N}&page=1&sparkline=false&price_change_percentage=24h`,
    10000,
  )) as GeckoCoin[];
  if (!Array.isArray(list) || list.length < 5) throw new Error("empty");
  return list.map((coin) => ({
    id: String(coin.id ?? ""),
    symbol: String(coin.symbol ?? "").toUpperCase(),
    name: String(coin.name ?? ""),
    image: String(coin.image ?? ""),
    rank: num(coin.market_cap_rank) || 9999,
    usd: num(coin.current_price),
    change: num(coin.price_change_percentage_24h),
    marketCap: num(coin.market_cap),
    volume: num(coin.total_volume),
  }));
}

async function fromBackend(): Promise<CryptoCoin[]> {
  const response = await apiFetch<{ data?: GeckoCoin[] }>("/api/crypto/top", { auth: false, timeoutMs: 25000 });
  const list = response.data;
  if (!Array.isArray(list) || list.length < 5) throw new Error("empty");
  return list.slice(0, TOP_N).map((coin) => ({
    id: String(coin.id ?? ""),
    symbol: String(coin.symbol ?? "").toUpperCase(),
    name: String(coin.name ?? coin.symbol ?? ""),
    image: String(coin.image ?? ""),
    rank: num(coin.rank) || 9999,
    usd: num(coin.price),
    change: num(coin.change_24h ?? coin.change),
    marketCap: num(coin.market_cap ?? coin.mcap),
    volume: num(coin.volume),
  }));
}

// Binance faqat narx beradi: nom va tartib shu ro'yxatdan
const BINANCE_COINS: [string, string][] = [
  ["BTC", "Bitcoin"],
  ["ETH", "Ethereum"],
  ["BNB", "BNB"],
  ["SOL", "Solana"],
  ["XRP", "XRP"],
  ["DOGE", "Dogecoin"],
  ["TON", "Toncoin"],
  ["ADA", "Cardano"],
  ["TRX", "TRON"],
  ["AVAX", "Avalanche"],
];

async function fromBinance(): Promise<CryptoCoin[]> {
  const symbols = JSON.stringify(BINANCE_COINS.map(([symbol]) => `${symbol}USDT`));
  const list = (await fetchJson(`https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(symbols)}`, 8000)) as GeckoCoin[];
  if (!Array.isArray(list)) throw new Error("empty");
  return list.flatMap((ticker) => {
    const symbol = String(ticker.symbol ?? "").replace(/USDT$/, "");
    const index = BINANCE_COINS.findIndex(([code]) => code === symbol);
    if (index < 0) return [];
    return [
      {
        id: symbol.toLowerCase(),
        symbol,
        name: BINANCE_COINS[index][1],
        image: "",
        rank: index + 1,
        usd: num(ticker.lastPrice),
        change: num(ticker.priceChangePercent),
        marketCap: 0,
        volume: num(ticker.quoteVolume),
      },
    ];
  });
}

const SOURCES: [CryptoSource, () => Promise<CryptoCoin[]>][] = [
  ["CoinGecko", fromCoinGecko],
  ["BankNews", fromBackend],
  ["Binance", fromBinance],
];

let cache: CryptoResult | null = null;
let pending: Promise<CryptoResult | null> | null = null;
const CACHE_MS = 5 * 60_000;

export function peekCrypto(): CryptoResult | null {
  return cache;
}

export function loadCrypto(force = false): Promise<CryptoResult | null> {
  if (!force && cache && Date.now() - cache.fetchedAt < CACHE_MS) return Promise.resolve(cache);
  pending ??= (async () => {
    for (const [source, load] of SOURCES) {
      try {
        const coins = uniqueBySymbol(await load());
        if (coins.length >= 3) {
          cache = { coins, source, fetchedAt: Date.now() };
          return cache;
        }
      } catch {
        // keyingi manba
      }
    }
    return cache; // hammasi ishlamasa — avvalgi natija (bo'lsa)
  })().finally(() => {
    pending = null;
  });
  return pending;
}

// Arzon tangalar (SHIB 0.00001) uchun kasr ko'proq, aks holda narx "0.00" bo'lib qoladi
export function coinPriceDigits(value: number): number {
  if (value >= 1) return 2;
  if (value >= 0.01) return 4;
  return 8;
}
