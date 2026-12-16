"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "./api";

// Admin paneldagi ochiq sozlamalar (bot username, kanal, aloqa, texnik xabar). Sirlar bu yerga kelmaydi.
export type PublicConfig = {
  site_name: string;
  bot_username: string;
  channel_url: string;
  support_telegram: string;
  support_email: string;
  maintenance_banner: string;
  ai_enabled: boolean;
};

const FALLBACK: PublicConfig = {
  site_name: "BankNews",
  bot_username: "",
  channel_url: "",
  support_telegram: "",
  support_email: "",
  maintenance_banner: "",
  ai_enabled: true,
};

let cache: PublicConfig | null = null;
let pending: Promise<PublicConfig> | null = null;

// Har maydon tipi tekshiriladi: server null yoki boshqa tip qaytarsa (masalan bo'sh sozlama), header/footer dagi
// .trim()/.replace() chaqiruvlari butun sahifani yiqitmasligi uchun zaxira qiymat qo'yiladi
export function normalizePublicConfig(raw: unknown): PublicConfig {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const result = { ...FALLBACK };
  for (const key of Object.keys(FALLBACK) as (keyof PublicConfig)[]) {
    const value = source[key];
    if (typeof value === typeof FALLBACK[key]) (result as Record<string, unknown>)[key] = value;
  }
  return result;
}

// Bir sahifada bir necha komponent so'rasa ham server bir marta chaqiriladi
export function loadPublicConfig(): Promise<PublicConfig> {
  if (cache) return Promise.resolve(cache);
  if (!pending) {
    pending = apiFetch<{ config?: unknown }>("/api/public-config", { auth: false, timeoutMs: 20000 })
      .then((data) => (cache = normalizePublicConfig(data.config)))
      .catch(() => FALLBACK) // server javob bermasa sayt baribir ishlaydi
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

export function usePublicConfig(): PublicConfig | null {
  const [config, setConfig] = useState<PublicConfig | null>(cache);
  useEffect(() => {
    let alive = true;
    loadPublicConfig().then((value) => alive && setConfig(value));
    return () => {
      alive = false;
    };
  }, []);
  return config;
}
