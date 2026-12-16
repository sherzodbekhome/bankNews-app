"use client";

import { cn } from "@/lib/cn";

// Yoqish/o'chirish tugmasi (role="switch"): ekran o'quvchi holatni "yoqilgan/o'chirilgan" deb o'qiydi
export function Switch({
  checked,
  onChange,
  label,
  disabled,
  id,
  describedBy,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
  id?: string;
  describedBy?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition disabled:cursor-not-allowed disabled:opacity-55",
        checked ? "border-primary bg-primary" : "border-line bg-surface-2",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "inline-block size-5 rounded-full shadow transition-transform",
          // O'chiq holatda tutqich text-muted rangida: oq tutqich/och chegara fonga nisbatan ~1.1–1.3:1 edi —
          // tugma umuman ko'rinmasdi (WCAG 1.4.11 ≥ 3:1). Endi muted/surface-2 = 5.5:1 (yorug'), 6.6:1 (qorong'i)
          checked ? "translate-x-6 bg-primary-fg" : "translate-x-1 bg-muted",
        )}
      />
    </button>
  );
}
