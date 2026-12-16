import type { MetadataRoute } from "next";
import { LANGS } from "@/i18n/config";
import { CURRENCIES } from "@/lib/config";
import { getBuildData } from "@/lib/rates/build-data";
import { listBanks } from "@/lib/rates/derive";
import { absoluteUrl, languageAlternates } from "@/components/site/seo";

// Statik eksportda sitemap.xml build vaqtida bir marta yoziladi
export const dynamic = "force-static";

// Kirish va kabinet shaxsiy sahifalar — sitemap ga kirmaydi (ular noindex)
const STATIC_PATHS: { path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" }[] = [
  { path: "/", priority: 1, changeFrequency: "daily" },
  { path: "/banklar/", priority: 0.9, changeFrequency: "daily" },
  { path: "/kalkulyator/", priority: 0.7, changeFrequency: "monthly" },
  { path: "/kripto/", priority: 0.6, changeFrequency: "daily" },
  { path: "/metallar/", priority: 0.6, changeFrequency: "daily" },
  { path: "/tahlil/", priority: 0.5, changeFrequency: "daily" },
  { path: "/haqida/", priority: 0.3, changeFrequency: "monthly" },
  { path: "/maxfiylik/", priority: 0.2, changeFrequency: "monthly" },
];

function absoluteAlternates(path: string): Record<string, string> {
  return Object.fromEntries(Object.entries(languageAlternates(path)).map(([lang, href]) => [lang, absoluteUrl(href)]));
}

export default function sitemap(): MetadataRoute.Sitemap {
  const data = getBuildData();
  const updated = data.updated ? new Date(data.updated) : new Date();
  const paths = [
    ...STATIC_PATHS,
    ...CURRENCIES.map((code) => ({ path: `/valyuta/${code.toLowerCase()}/`, priority: 0.8, changeFrequency: "daily" as const })),
    ...listBanks(data).map((bank) => ({ path: `/bank/${bank.slug}/`, priority: 0.6, changeFrequency: "daily" as const })),
  ];
  return paths.flatMap(({ path, priority, changeFrequency }) =>
    LANGS.map((lang) => ({
      url: absoluteUrl(`/${lang}${path}`),
      lastModified: updated,
      changeFrequency,
      priority,
      alternates: { languages: absoluteAlternates(path) },
    })),
  );
}
