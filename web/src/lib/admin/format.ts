import { formatNumber } from "@/lib/format";

// Admin panel formatlari: hammasi o'zbekcha va Toshkent vaqtida (umumiy lib/format.ts ustiga yupqa qatlam)

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const WEEKDAYS = ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];

export function fmtInt(value: number | null | undefined): string {
  return formatNumber(value, 0);
}

// O'zbekcha odatiy ko'rinish: 15.12.2026 10:55 (Toshkent). Brauzerlarning "uz" lokali turlicha chiqaradi
// (Chrome — 2026-12-15, Node — 15/12/2026), shuning uchun qismlardan o'zimiz yig'amiz.
function tashkentParts(value: string | number): Record<string, string> | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

export function fmtDateTime(iso: string | number | null | undefined): string {
  if (iso === null || iso === undefined || iso === "") return "—";
  const p = tashkentParts(iso);
  if (!p) return "—";
  return `${p.day}.${p.month}.${p.year} ${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  // Faqat sana (YYYY-MM-DD) — vaqt mintaqasisiz, kun siljimasin
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (plain) return `${plain[3]}.${plain[2]}.${plain[1]}`;
  const p = tashkentParts(iso);
  return p ? `${p.day}.${p.month}.${p.year}` : "—";
}

// "YYYY-MM-DD" (Toshkent kuni) — vaqt mintaqasi siljimasin deb Date ga aylantirmasdan bo'lamiz
function dayParts(day: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  return match ? { y: +match[1], m: +match[2], d: +match[3] } : null;
}

export function fmtDayShort(day: string): string {
  const p = dayParts(day);
  return p ? `${String(p.d).padStart(2, "0")}.${String(p.m).padStart(2, "0")}` : day;
}

export function fmtDayLong(day: string, withWeekday = false): string {
  const p = dayParts(day);
  if (!p) return day;
  const text = `${p.d}-${MONTHS[p.m - 1]}`;
  if (!withWeekday) return text;
  const weekday = WEEKDAYS[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()];
  return `${weekday}, ${text}`;
}

// "hozirgina" / "5 daqiqa oldin" — now tashqaridan beriladi (render toza bo'lsin, useNow bilan yangilanadi)
export function fmtAgo(iso: string | number | null | undefined, now: number): string {
  if (iso === null || iso === undefined || iso === "") return "—";
  const time = typeof iso === "number" ? iso : new Date(iso).getTime();
  if (!Number.isFinite(time)) return "—";
  const seconds = Math.max(0, Math.round((now - time) / 1000));
  if (seconds < 45) return "hozirgina";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} daqiqa oldin`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} soat oldin`;
  const days = Math.round(hours / 24);
  if (days < 31) return `${days} kun oldin`;
  return fmtDate(new Date(time).toISOString());
}

// "580 daqiqa" → "9 soat 40 daqiqa"
export function fmtMinutes(total: number | null | undefined): string {
  if (total === null || total === undefined || !Number.isFinite(total)) return "—";
  const hours = Math.floor(total / 60);
  const minutes = Math.round(total % 60);
  if (hours === 0) return `${minutes} daqiqa`;
  if (hours < 48) return minutes ? `${hours} soat ${minutes} daqiqa` : `${hours} soat`;
  return `${Math.round(hours / 24)} kun`;
}

// Katta summalar: 500 000 000 → "500 mln"
export function fmtMoneyShort(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (Math.abs(value) >= 1e9) return `${formatNumber(value / 1e9, value % 1e9 ? 1 : 0)} mlrd`;
  if (Math.abs(value) >= 1e6) return `${formatNumber(value / 1e6, value % 1e6 ? 1 : 0)} mln`;
  return formatNumber(value, 0);
}

// Toshkent vaqti bo'yicha <input type="datetime-local"> qiymati (YYYY-MM-DDTHH:mm)
export function tashkentInputValue(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

export function initials(name: string | null | undefined): string {
  const words = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  return (words[0][0] + (words[1]?.[0] ?? "")).toUpperCase();
}

// Faqat soat:daqiqa (Toshkent) — "yangilandi 10:55"
export function fmtTime(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
}
