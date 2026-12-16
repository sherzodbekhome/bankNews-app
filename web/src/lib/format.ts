import { INTL_LOCALE, type Lang } from "@/i18n/config";

// Raqam formati butun saytda bir xil: minglik — bo'linmaydigan bo'sh joy (U+00A0), kasr — nuqta.
// Mobil ilovadagi CalcCore.formatNumber bilan bir xil natija beradi.
const GROUP = " ";

export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const fixed = Math.abs(value).toFixed(digits);
  const [int, frac] = fixed.split(".");
  const negative = value < 0 && /[1-9]/.test(fixed);
  return (negative ? "−" : "") + int.replace(/\B(?=(\d{3})+(?!\d))/g, GROUP) + (frac ? `.${frac}` : "");
}

// Kurs: 100 dan kichik bo'lsa 2 kasr (RUB 146.69), katta bo'lsa ham 2 kasr (USD 12 198.58)
export function formatRate(value: number | null | undefined): string {
  return formatNumber(value, 2);
}

// O'zgarish: belgi bilan (+12.81 / −20.34)
export function formatSigned(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return sign + formatNumber(value, digits);
}

export function formatPercent(value: number | null | undefined, digits = 2, signed = true): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return (signed ? formatSigned(value, digits) : formatNumber(value, digits)) + "%";
}

// Sana va vaqt har doim Toshkent vaqtida (foydalanuvchi qayerda bo'lishidan qat'i nazar — kurs O'zbekistonniki)
export function formatDateTime(iso: string | number | Date | null | undefined, lang: Lang, withTime = true): string {
  if (!iso) return "—";
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(INTL_LOCALE[lang], {
    timeZone: "Asia/Tashkent",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}),
  }).format(date);
}

// "5 daqiqa oldin" — Intl.RelativeTimeFormat (uz lokalida ham ishlaydi)
export function timeAgo(iso: string | number | Date | null | undefined, lang: Lang): string {
  if (!iso) return "—";
  const date = iso instanceof Date ? iso : new Date(iso);
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  if (!Number.isFinite(seconds)) return "—";
  const rtf = new Intl.RelativeTimeFormat(INTL_LOCALE[lang], { numeric: "auto" });
  const abs = Math.abs(seconds);
  if (abs < 60) return rtf.format(seconds, "second");
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), "hour");
  return rtf.format(Math.round(seconds / 86400), "day");
}
