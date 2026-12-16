// Sayt tillari. URL har doim tildan boshlanadi: /uz/..., /ru/..., /en/...
export const LANGS = ["uz", "ru", "en"] as const;
export type Lang = (typeof LANGS)[number];

export const DEFAULT_LANG: Lang = "uz";

export function isLang(value: string): value is Lang {
  return (LANGS as readonly string[]).includes(value);
}

// Til almashtirgichda har til o'z nomi bilan ko'rsatiladi
export const LANG_NAMES: Record<Lang, string> = {
  uz: "Oʻzbekcha",
  ru: "Русский",
  en: "English",
};

// <html lang> va hreflang uchun
export const HTML_LANG: Record<Lang, string> = {
  uz: "uz",
  ru: "ru",
  en: "en",
};

// Sana/vaqt formatlash uchun Intl lokali
export const INTL_LOCALE: Record<Lang, string> = {
  uz: "uz-Latn-UZ",
  ru: "ru-RU",
  en: "en-GB",
};
