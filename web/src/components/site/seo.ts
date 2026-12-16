import type { Metadata } from "next";
import { HTML_LANG, LANGS, type Lang } from "@/i18n/config";
import { SITE_URL } from "@/lib/config";

// Har sahifa uchun bir xil SEO qoidasi: kanonik manzil, 3 til uchun hreflang (+ x-default = o'zbekcha),
// OpenGraph. Layout'dagi canonical bolalar sahifaga meros o'tmasligi uchun har sahifa o'zinikini beradi.
const OG_LOCALE: Record<Lang, string> = { uz: "uz_UZ", ru: "ru_RU", en: "en_US" };

export function languageAlternates(path: string): Record<string, string> {
  return {
    ...Object.fromEntries(LANGS.map((lang) => [HTML_LANG[lang], `/${lang}${path}`])),
    "x-default": `/uz${path}`,
  };
}

export function pageMetadata({
  lang,
  path,
  title,
  description,
  noindex = false,
}: {
  lang: Lang;
  path: string; // "/" yoki "/banklar/" — til prefiksisiz, "/" bilan tugaydi
  title?: string;
  description: string;
  noindex?: boolean;
}): Metadata {
  const url = `/${lang}${path}`;
  return {
    ...(title ? { title } : {}),
    description,
    alternates: { canonical: url, languages: languageAlternates(path) },
    openGraph: {
      type: "website",
      siteName: "BankNews",
      ...(title ? { title } : {}),
      description,
      url,
      locale: OG_LOCALE[lang],
      alternateLocale: LANGS.filter((other) => other !== lang).map((other) => OG_LOCALE[other]),
    },
    twitter: { card: "summary", ...(title ? { title } : {}), description },
    ...(noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

export function absoluteUrl(path: string): string {
  return `${SITE_URL}${path}`;
}
