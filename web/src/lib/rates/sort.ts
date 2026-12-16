// Jadval saralash: bo'sh qiymat (kurs berilmagan) yo'nalishdan qat'i nazar har doim oxirida turadi —
// aks holda "o'sish" tartibida "—" qatorlari eng tepaga chiqib, eng arzon bankni yashirardi.
export type SortDirection = "asc" | "desc";

export function compareValues(a: number | string | null | undefined, b: number | string | null | undefined, direction: SortDirection): number {
  const emptyA = a === null || a === undefined || a === "" || a === 0;
  const emptyB = b === null || b === undefined || b === "" || b === 0;
  if (emptyA && emptyB) return 0;
  if (emptyA) return 1;
  if (emptyB) return -1;
  const result = typeof a === "string" && typeof b === "string" ? a.localeCompare(b) : Number(a) - Number(b);
  return direction === "asc" ? result : -result;
}

export function sortBy<T>(rows: T[], pick: (row: T) => number | string | null | undefined, direction: SortDirection): T[] {
  return [...rows].sort((a, b) => compareValues(pick(a), pick(b), direction));
}
