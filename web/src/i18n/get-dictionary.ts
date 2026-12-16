import type { Lang } from "./config";
import type { Dictionary } from "./dictionaries/uz";

// Har til alohida chunk bo'lib yuklanadi — sahifa faqat o'z tilini oladi
const loaders: Record<Lang, () => Promise<Dictionary>> = {
  uz: () => import("./dictionaries/uz").then((m) => m.uz),
  ru: () => import("./dictionaries/ru").then((m) => m.ru),
  en: () => import("./dictionaries/en").then((m) => m.en),
};

export async function getDictionary(lang: Lang): Promise<Dictionary> {
  return loaders[lang]();
}

export type { Dictionary };
