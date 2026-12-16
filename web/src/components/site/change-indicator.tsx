"use client";

import { useDict } from "@/i18n/i18n-provider";
import { formatPercent, formatSigned } from "@/lib/format";
import { cn } from "@/lib/cn";

// O'zgarish: rang yolg'iz ma'no tashimaydi — strelka va ekran o'quvchi uchun so'z ham bor
export function ChangeIndicator({
  diff,
  pct,
  digits = 2,
  showPct = true,
  unit = "",
  className,
}: {
  diff: number | null | undefined;
  pct?: number | null;
  digits?: number;
  showPct?: boolean;
  unit?: string; // masalan "%" — foizning o'zi o'zgarish bo'lsa
  className?: string;
}) {
  const dict = useDict();
  if (diff === null || diff === undefined || !Number.isFinite(diff)) return <span className={cn("text-muted", className)}>—</span>;
  const direction = diff > 0 ? "up" : diff < 0 ? "down" : "flat";
  const tone = direction === "up" ? "text-success" : direction === "down" ? "text-danger" : "text-muted";
  const word = direction === "up" ? dict.rates.up : direction === "down" ? dict.rates.down : dict.rates.unchanged;
  return (
    <span className={cn("num inline-flex items-center gap-1 font-semibold whitespace-nowrap", tone, className)}>
      <span aria-hidden="true" className="text-[0.7em]">
        {direction === "up" ? "▲" : direction === "down" ? "▼" : "●"}
      </span>
      <span className="sr-only">{word}</span>
      {formatSigned(diff, digits)}
      {unit}
      {showPct && pct !== null && pct !== undefined && <span className="font-medium opacity-90">({formatPercent(pct)})</span>}
    </span>
  );
}
