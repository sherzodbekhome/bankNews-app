// Bank nomidan URL uchun slug: lotin, kichik harf, "-" bilan.
// Apostrofning barcha ko'rinishlari olib tashlanadi: banks_data.json da "O‘zsanoatqurilishbank" (U+2018),
// qo'lda kiritilgan nomlarda "O'z…" yoki rasmiy "Oʻz…" (U+02BB) bo'lishi mumkin — hammasi bitta slugga tushsin.
const APOSTROPHES = /['‘’ʻʼ`´]/g;

// Kirill nomlar (ehtimoliy) uchun oddiy transliteratsiya
const CYRILLIC: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l",
  м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts", ч: "ch", ш: "sh",
  щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya", ў: "o", қ: "q", ғ: "g", ҳ: "h",
};

export function bankSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(APOSTROPHES, "")
    .replace(/[а-яёўқғҳ]/g, (char) => CYRILLIC[char] ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
