"use client";

import { useCallback, useEffect, useEffectEvent, useState } from "react";

// Admin sahifalari uchun kichik ma'lumot yuklash hooki (alohida kutubxonasiz):
//  - kalit o'zgarsa eski so'rov bekor qilinadi (AbortController) — kech kelgan javob yangisini bosmaydi;
//  - intervalMs berilsa davriy yangilanadi, tab yashirin bo'lsa to'xtaydi, qaytganda darhol yangilaydi;
//  - qayta yuklashda oldingi ma'lumot ko'rinib turadi (jadval/grafik sakramaydi).

type Snapshot<T> = { key: string; nonce: number; data: T | undefined; error: unknown; at: number | null };

export type AdminQuery<T> = {
  data: T | undefined; // faqat joriy kalit uchun
  lastData: T | undefined; // oxirgi kelgan ma'lumot (filtr almashganda eski jadvalni xira ko'rsatish uchun)
  error: unknown; // joriy kalitning oxirgi xatosi, null — xato yo'q
  loading: boolean; // joriy kalit uchun hali ma'lumot yo'q
  refreshing: boolean; // qayta yuklash yoki kalit almashishi ketmoqda
  updatedAt: number | null;
  reload: () => void;
  mutate: (update: (data: T) => T) => void;
};

export function useAdminQuery<T>(
  key: string | null,
  fetcher: (signal: AbortSignal) => Promise<T>,
  options: { intervalMs?: number } = {},
): AdminQuery<T> {
  const { intervalMs } = options;
  const [snap, setSnap] = useState<Snapshot<T> | null>(null);
  const [nonce, setNonce] = useState(0);
  // fetcher har renderda yangi funksiya — effektni qayta ishga tushirmasligi uchun
  const runFetch = useEffectEvent((signal: AbortSignal) => fetcher(signal));

  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let paused = false;

    const schedule = () => {
      if (!intervalMs || controller.signal.aborted) return;
      timer = setTimeout(() => {
        // Ko'rinmayotgan tabda serverni bekorga so'rovga tutmaymiz
        if (document.visibilityState === "hidden") {
          paused = true;
          return;
        }
        load();
      }, intervalMs);
    };

    const load = () => {
      runFetch(controller.signal)
        .then(
          (data) => {
            if (!controller.signal.aborted) setSnap({ key, nonce, data, error: null, at: Date.now() });
          },
          (error: unknown) => {
            if (controller.signal.aborted) return;
            setSnap((prev) => ({
              key,
              nonce,
              data: prev && prev.key === key ? prev.data : undefined,
              error,
              at: prev && prev.key === key ? prev.at : null,
            }));
          },
        )
        .finally(schedule);
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible" && paused) {
        paused = false;
        load();
      }
    };

    load();
    if (intervalMs) document.addEventListener("visibilitychange", onVisibility);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [key, nonce, intervalMs]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const mutate = useCallback(
    (update: (data: T) => T) =>
      setSnap((prev) => (prev && prev.data !== undefined ? { ...prev, data: update(prev.data) } : prev)),
    [],
  );

  const current = snap && snap.key === key ? snap : null;
  const settled = current !== null && current.nonce === nonce;
  return {
    data: current?.data,
    lastData: snap?.data,
    error: settled ? current.error : null,
    loading: key !== null && current?.data === undefined && !settled,
    refreshing: key !== null && !settled,
    updatedAt: current?.at ?? null,
    reload,
    mutate,
  };
}

// Joriy vaqt (har `intervalMs` da yangilanadi) — "5 daqiqa oldin" kabi yozuvlar o'z-o'zidan yangilansin
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

// Qidiruv maydoni: har harfda emas, yozish to'xtaganda so'rov ketadi
export function useDebounced<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}
