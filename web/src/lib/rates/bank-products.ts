"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { bankSlug } from "./slug";

// Depozit/kredit mahsulotlari: GET /api/bank-products (admin panelda tahrirlanadi, 5 daqiqa kesh).
// Server ?kind= filtrini qabul qiladi; bank bo'yicha filtr klientda slug orqali qilinadi.
export type BankProduct = {
  id: number;
  bank: string;
  slug: string;
  kind: "deposit" | "credit";
  rate: number;
  min_amount: number | null;
  max_amount: number | null;
  term_months: number | null;
  currency: string;
  note: string;
  as_of: string | null;
};

export type ProductsState = { status: "loading" | "ready" | "error"; items: BankProduct[] };

const optionalNumber = (value: unknown) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

function normalize(raw: unknown): BankProduct[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const row = item as Record<string, unknown>;
    const rate = Number(row.rate);
    const bank = typeof row.bank === "string" ? row.bank : "";
    if (!bank || !Number.isFinite(rate) || (row.kind !== "deposit" && row.kind !== "credit")) return [];
    return [
      {
        id: Number(row.id) || 0,
        bank,
        slug: bankSlug(bank),
        kind: row.kind,
        rate,
        min_amount: optionalNumber(row.min_amount),
        max_amount: optionalNumber(row.max_amount),
        term_months: optionalNumber(row.term_months),
        currency: typeof row.currency === "string" && row.currency ? row.currency : "UZS",
        note: typeof row.note === "string" ? row.note : "",
        as_of: typeof row.as_of === "string" ? row.as_of : null,
      },
    ];
  });
}

let cache: BankProduct[] | null = null;
let pending: Promise<BankProduct[]> | null = null;

export function loadBankProducts(): Promise<BankProduct[]> {
  if (cache) return Promise.resolve(cache);
  pending ??= apiFetch<{ items?: unknown }>("/api/bank-products", { auth: false, timeoutMs: 30000 })
    .then((data) => (cache = normalize(data.items)))
    .finally(() => {
      pending = null;
    });
  return pending;
}

// 503 (baza yo'q) yoki eski server (404) — xato holati, sahifa buzilmaydi
export function useBankProducts(): ProductsState {
  const [state, setState] = useState<ProductsState>(() => (cache ? { status: "ready", items: cache } : { status: "loading", items: [] }));
  useEffect(() => {
    if (cache) return;
    let alive = true;
    loadBankProducts()
      .then((items) => alive && setState({ status: "ready", items }))
      .catch(() => alive && setState({ status: "error", items: [] }));
    return () => {
      alive = false;
    };
  }, []);
  return state;
}
