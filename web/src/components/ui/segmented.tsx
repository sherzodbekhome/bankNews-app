"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

// Bir nechta variantdan bittasini tanlash (tablar). role="tablist" + strelka tugmalari bilan boshqariladi.
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  const move = (delta: number, list: HTMLElement) => {
    const index = options.findIndex((o) => o.value === value);
    const nextIndex = (index + delta + options.length) % options.length;
    onChange(options[nextIndex].value);
    // ARIA tabs: fokus ham yangi tanlangan tabga o'tadi (aks holda fokus tabIndex=-1 tugmada qoladi
    // va ekran o'quvchi yangi tanlovni e'lon qilmaydi)
    list.querySelectorAll<HTMLElement>('[role="tab"]')[nextIndex]?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn("inline-flex rounded-xl border border-line bg-surface-2 p-1", className)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          move(e.key === "ArrowRight" ? 1 : -1, e.currentTarget);
        }
      }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-lg px-3.5 py-1.5 text-sm font-semibold transition",
              selected ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
