"use client";

import { BANKS_DATA_URL, type CurrencyCode } from "@/lib/config";
import { normalizeBanksData, parseCbuResponse, type SeriesPoint } from "./derive";
import type { BanksData, CbuRates } from "./types";

// Brauzerdagi ma'lumot manbalari (mobil ilovadagi frontend/modules/market-data.js bilan bir xil manbalar):
//  - banks_data.json: GitHub raw (CORS ochiq), kuniga 3 marta yangilanadi
//  - MB kurslari: cbu.uz JSON (CORS ochiq), barcha 9 valyuta
// Natija modul darajasida eslab qolinadi: sahifadan sahifaga o'tganda qayta yuklanmaydi.

export const CBU_URL = "https://cbu.uz/uz/arkhiv-kursov-valyut/json/";

export async function fetchJson(url: string, timeoutMs: number, init?: RequestInit): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

// Bir xil so'rovni bir vaqtda bir marta yuborish; xato bo'lsa keyingi chaqiruv qayta urinadi
function memo<T>(loader: () => Promise<T | null>) {
  let promise: Promise<T | null> | null = null;
  let value: T | null = null;
  return {
    load(): Promise<T | null> {
      if (value) return Promise.resolve(value);
      promise ??= loader()
        .catch(() => null)
        .then((result) => {
          value = result;
          promise = null;
          return result;
        });
      return promise;
    },
    peek: () => value,
  };
}

const freshBanks = memo<BanksData>(async () =>
  normalizeBanksData(await fetchJson(BANKS_DATA_URL, 12000, { cache: "no-cache" })),
);

const liveCbu = memo<CbuRates>(async () => {
  const rates = parseCbuResponse(await fetchJson(CBU_URL, 10000));
  return rates.USD ? rates : null;
});

export const loadFreshBanksData = freshBanks.load;
export const peekFreshBanksData = freshBanks.peek;
export const loadLiveCbu = liveCbu.load;
export const peekLiveCbu = liveCbu.peek;

// ── Tarix (USD/EUR/RUB dan boshqa valyutalar uchun) ──
// banks_data.json da faqat 3 valyuta tarixi bor. Qolganlari uchun MB arxividan har 3 kunda bitta nuqta
// olinadi (11 ta kichik so'rov) — 30 kunlik grafik uchun yetarli va serverni ortiqcha yuklamaydi.
const HISTORY_DAYS = 30;
const HISTORY_STEP = 3;
const historyCache = new Map<string, Promise<SeriesPoint[]>>();

function isoDay(offsetDays: number): string {
  const date = new Date(Date.now() - offsetDays * 86_400_000);
  return date.toISOString().slice(0, 10);
}

async function fetchCbuDay(code: CurrencyCode, day: string): Promise<SeriesPoint | null> {
  try {
    const rates = parseCbuResponse(await fetchJson(`${CBU_URL}${code}/${day}/`, 10000));
    const rate = rates[code];
    return rate ? { date: rate.date ?? day, value: rate.rate } : null;
  } catch {
    return null;
  }
}

export function loadCbuHistory(code: CurrencyCode): Promise<SeriesPoint[]> {
  const existing = historyCache.get(code);
  if (existing) return existing;
  const days: string[] = [];
  for (let offset = HISTORY_DAYS; offset >= 0; offset -= HISTORY_STEP) days.push(isoDay(offset));
  if (days[days.length - 1] !== isoDay(0)) days.push(isoDay(0));
  const request = Promise.all(days.map((day) => fetchCbuDay(code, day))).then((points) => {
    // Dam olish kunlari MB oldingi kurs sanasini qaytaradi — bir xil sanalar birlashtiriladi
    const byDate = new Map<string, SeriesPoint>();
    for (const point of points) if (point) byDate.set(point.date, point);
    const series = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
    if (series.length < 2) historyCache.delete(code);
    return series;
  });
  historyCache.set(code, request);
  return request;
}
