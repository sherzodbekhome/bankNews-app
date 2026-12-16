"use client";

import { useCallback, useSyncExternalStore } from "react";
import { CURRENCIES, STORAGE, type CurrencyCode } from "@/lib/config";

// Sevimli valyutalar faqat shu qurilmada (localStorage). Bir nechta komponent (bosh sahifa jadvali,
// kabinet) bir-biridan xabardor bo'lishi uchun kichik "store".
const listeners = new Set<() => void>();
let memory: string = "[]"; // localStorage yopiq bo'lsa
const EMPTY: CurrencyCode[] = [];
let lastRaw = "";
let lastValue: CurrencyCode[] = EMPTY;

function readRaw(): string {
  try {
    return window.localStorage.getItem(STORAGE.favorites) ?? memory;
  } catch {
    return memory;
  }
}

// useSyncExternalStore bir xil qiymat uchun bir xil massiv kutadi — shuning uchun parse natijasi eslab qolinadi
function snapshot(): CurrencyCode[] {
  const raw = readRaw();
  if (raw === lastRaw) return lastValue;
  lastRaw = raw;
  try {
    const parsed = JSON.parse(raw);
    lastValue = Array.isArray(parsed) ? CURRENCIES.filter((code) => parsed.includes(code)) : EMPTY;
  } catch {
    lastValue = EMPTY;
  }
  return lastValue;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useFavorites() {
  const favorites = useSyncExternalStore(subscribe, snapshot, () => EMPTY);
  const toggle = useCallback((code: CurrencyCode) => {
    const current = snapshot();
    const next = current.includes(code) ? current.filter((item) => item !== code) : [...current, code];
    memory = JSON.stringify(next);
    try {
      window.localStorage.setItem(STORAGE.favorites, memory);
    } catch {
      // saqlanmasa ham joriy sahifada ishlaydi
    }
    listeners.forEach((listener) => listener());
  }, []);
  return { favorites, toggle };
}
