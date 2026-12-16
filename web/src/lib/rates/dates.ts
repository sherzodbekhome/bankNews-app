// Sana formati qo'lda: statik HTML (Node ICU) va brauzer (Chrome ICU) "uz" lokalini har xil formatlaydi —
// Intl ishlatilsa hydration xatosi chiqadi. Toshkent vaqti doim UTC+5 (yozgi vaqt yo'q).
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

const pad = (value: number) => String(value).padStart(2, "0");

function toTashkent(value: string | number | Date): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getTime() + TASHKENT_OFFSET_MS);
}

// "2026-12-14T20:11:08Z" → "15.12.2026, 01:11"
export function formatStamp(value: string | number | Date | null | undefined, withTime = true): string {
  if (value === null || value === undefined || value === "") return "—";
  // Faqat sana ("2026-12-15") — vaqt mintaqasiga bog'lamasdan
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-");
    return `${day}.${month}.${year}`;
  }
  const date = toTashkent(value);
  if (!date) return "—";
  const day = `${pad(date.getUTCDate())}.${pad(date.getUTCMonth() + 1)}.${date.getUTCFullYear()}`;
  return withTime ? `${day}, ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}` : day;
}

// Grafik o'qi uchun qisqa sana: "2026-12-14" → "14.12"
export function formatShortDate(isoDay: string): string {
  const match = isoDay.match(/^\d{4}-(\d{2})-(\d{2})/);
  return match ? `${match[2]}.${match[1]}` : isoDay;
}

export type RelativeLabels = { justNow: string; minutesAgo: string; hoursAgo: string; daysAgo: string };

// "4 soat oldin" — lug'atdan: Chrome'ning "uz" lokali Intl.RelativeTimeFormat da "-4 h" beradi
export function relativeTime(value: string | number | Date, now: number, labels: RelativeLabels): string {
  const time = (value instanceof Date ? value : new Date(value)).getTime();
  if (!Number.isFinite(time)) return "";
  const minutes = Math.max(0, Math.round((now - time) / 60_000));
  const pick = (template: string, n: number) => template.replace("{n}", String(n));
  if (minutes < 1) return labels.justNow;
  if (minutes < 60) return pick(labels.minutesAgo, minutes);
  if (minutes < 60 * 24) return pick(labels.hoursAgo, Math.round(minutes / 60));
  return pick(labels.daysAgo, Math.round(minutes / 1440));
}
