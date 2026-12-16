"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Lang } from "./config";
import type { Dictionary } from "./dictionaries/uz";

type I18nValue = { lang: Lang; dict: Dictionary };

const I18nContext = createContext<I18nValue | null>(null);

// Layout server tomonda lug'atni yuklab, klient komponentlarga shu kontekst orqali beradi
export function I18nProvider({ lang, dict, children }: I18nValue & { children: ReactNode }) {
  return <I18nContext.Provider value={{ lang, dict }}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n faqat I18nProvider ichida ishlatiladi");
  return value;
}

export const useDict = () => useI18n().dict;
export const useLang = () => useI18n().lang;
