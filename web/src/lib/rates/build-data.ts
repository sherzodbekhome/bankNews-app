import { readFileSync } from "node:fs";
import { join } from "node:path";
import { normalizeBanksData } from "./derive";
import { EMPTY_BANKS_DATA, type BanksData } from "./types";

// Faqat server (build) kodi: statik sahifalar ../backend/banks_data.json dan yaratiladi.
// Shunda HTML da kurslar darhol bor (SEO, JS o'chiq bo'lsa ham), brauzer keyin yangisini oladi.
// Fayl topilmasa ham build to'xtamaydi — sahifalar bo'sh holat bilan chiqadi.
let cached: BanksData | null = null;

export function getBuildData(): BanksData {
  if (cached) return cached;
  try {
    const file = join(process.cwd(), "..", "backend", "banks_data.json");
    cached = normalizeBanksData(JSON.parse(readFileSync(file, "utf8"))) ?? EMPTY_BANKS_DATA;
  } catch {
    cached = EMPTY_BANKS_DATA;
  }
  return cached;
}
