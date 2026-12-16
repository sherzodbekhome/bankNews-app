"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { cbuFromBanksData, listBanks, mergeBanksData } from "@/lib/rates/derive";
import { bankSlug } from "@/lib/rates/slug";
import { loadFreshBanksData, loadLiveCbu, peekFreshBanksData, peekLiveCbu } from "@/lib/rates/client";
import type { BanksData, CbuRates } from "@/lib/rates/types";

// Sahifa build paytidagi ma'lumot bilan darhol chiziladi (SEO va tezlik), so'ng brauzer
// GitHub dagi yangi banks_data.json va cbu.uz dagi bugungi kursni oladi. Xato bo'lsa — build ma'lumoti qoladi.
export type LoadStatus = "loading" | "fresh" | "failed";

type MarketValue = {
  data: BanksData;
  cbu: CbuRates;
  dataStatus: LoadStatus;
  cbuStatus: LoadStatus;
  // Bank sahifasi faqat build paytida bor banklar uchun yaratilgan — yangi bank uchun havola 404 bermasin
  bankPath: (name: string) => string | null;
};

const MarketContext = createContext<MarketValue | null>(null);

function newer(fresh: BanksData | null, initial: BanksData): boolean {
  if (!fresh) return false;
  if (!initial.updated || !fresh.updated) return true;
  return fresh.updated >= initial.updated;
}

export function MarketProvider({ initial, children }: { initial: BanksData; children: ReactNode }) {
  const [fresh, setFresh] = useState<BanksData | null>(peekFreshBanksData);
  const [live, setLive] = useState<CbuRates | null>(peekLiveCbu);
  const [dataStatus, setDataStatus] = useState<LoadStatus>(() => (peekFreshBanksData() ? "fresh" : "loading"));
  const [cbuStatus, setCbuStatus] = useState<LoadStatus>(() => (peekLiveCbu() ? "fresh" : "loading"));

  useEffect(() => {
    let alive = true;
    loadFreshBanksData().then((value) => {
      if (!alive) return;
      setFresh(value);
      setDataStatus(value ? "fresh" : "failed");
    });
    loadLiveCbu().then((value) => {
      if (!alive) return;
      setLive(value);
      setCbuStatus(value ? "fresh" : "failed");
    });
    return () => {
      alive = false;
    };
  }, []);

  const knownSlugs = useMemo(() => new Set(listBanks(initial).map((bank) => bank.slug)), [initial]);

  const value = useMemo<MarketValue>(() => {
    const data = newer(fresh, initial) ? mergeBanksData(fresh as BanksData, initial) : initial;
    // MB kursi: avval cbu.uz (9 valyuta), bo'lmasa banks_data dagi USD/EUR/RUB
    const cbu: CbuRates = { ...cbuFromBanksData(data), ...(live ?? {}) };
    const bankPath = (name: string) => {
      const slug = bankSlug(name);
      return knownSlugs.has(slug) ? `/bank/${slug}/` : null;
    };
    return { data, cbu, dataStatus, cbuStatus, bankPath };
  }, [fresh, live, initial, dataStatus, cbuStatus, knownSlugs]);

  return <MarketContext.Provider value={value}>{children}</MarketContext.Provider>;
}

export function useMarket(): MarketValue {
  const value = useContext(MarketContext);
  if (!value) throw new Error("useMarket faqat MarketProvider ichida ishlatiladi");
  return value;
}
