"use client";

import { useId, type ReactNode } from "react";
import { parseAmount } from "@/lib/calc/convert";
import { formatNumber } from "@/lib/format";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";

// Kalkulyatorlar uchun umumiy kichik bloklar: raqam maydoni, natija kartasi, ulush chizig'i

export function NumberField({
  label,
  value,
  onChange,
  error,
  hint,
  suffix,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  suffix?: string;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-text">
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? noteId : undefined}
          className="num font-semibold"
        />
        {suffix && <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-muted">{suffix}</span>}
      </div>
      {(error || hint) && (
        <p id={noteId} className={cn("text-xs", error ? "text-danger" : "text-muted")}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

// Maydon qiymatini tekshirish: bo'sh/noto'g'ri bo'lsa xato matni, aks holda son
export function readNumber(raw: string, check: (value: number) => boolean): { value: number; ok: boolean } {
  const value = parseAmount(raw);
  return { value, ok: Number.isFinite(value) && check(value) };
}

export function ResultTile({ label, value, emphasis = false }: { label: string; value: ReactNode; emphasis?: boolean }) {
  return (
    <div className={cn("rounded-xl px-4 py-3", emphasis ? "bg-primary text-primary-fg" : "bg-surface-2")}>
      <p className={cn("text-xs font-medium", emphasis ? "opacity-85" : "text-muted")}>{label}</p>
      <p className={cn("num mt-1 text-xl font-bold break-words", emphasis ? "" : "text-text")}>{value}</p>
    </div>
  );
}

export function money(value: number | null | undefined, suffix: string): string {
  return value === null || value === undefined || !Number.isFinite(value) ? "—" : `${formatNumber(value)} ${suffix}`;
}

// Butun → qismlar (masalan asosiy qarz va foiz): ingichka segmentli chiziq + qiymatli legend.
// Ranglar dataviz validatoridan o'tgan (1- va 2-slot); legendda raqam bor — rang yolg'iz ma'no tashimaydi.
export function SplitBar({ parts, label }: { parts: { label: string; value: number; tone: "a" | "b" }[]; label: string }) {
  const total = parts.reduce((sum, part) => sum + Math.max(0, part.value), 0);
  if (total <= 0) return null;
  const color = { a: "bg-[#257de0] dark:bg-[#338ced]", b: "bg-[#f47230] dark:bg-[#e76624]" };
  return (
    <figure className="flex flex-col gap-2">
      <div className="flex h-2 w-full gap-0.5" role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(", ")}`}>
        {parts
          .filter((part) => part.value > 0)
          .map((part) => (
            <span key={part.label} className={cn("h-full rounded-full", color[part.tone])} style={{ width: `${(part.value / total) * 100}%` }} />
          ))}
      </div>
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {parts.map((part) => (
          <span key={part.label} className="inline-flex items-center gap-2 text-muted">
            <span aria-hidden="true" className={cn("size-2.5 rounded-sm", color[part.tone])} />
            {part.label}:{" "}
            <span className="num font-semibold text-text">
              {Math.round((part.value / total) * 100)}%
            </span>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
