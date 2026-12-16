"use client";

import type { ReactNode } from "react";
import { fmtInt } from "@/lib/admin/format";
import { cn } from "@/lib/cn";
import { IconChevronLeft, IconChevronRight } from "./icons";

// Sahifalash: "1–50 / 312" + oldingi/keyingi + yaqin sahifa raqamlari (kichik ekranda faqat strelkalar)
export function Pagination({
  page,
  pageSize,
  total,
  onChange,
  className,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
  className?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize && page === 1) {
    return total > 0 ? <p className={cn("text-sm text-muted", className)}>Jami: <span className="num">{fmtInt(total)}</span></p> : null;
  }
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const numbers = pageWindow(page, pages);

  return (
    <nav aria-label="Sahifalar" className={cn("flex flex-wrap items-center justify-between gap-3", className)}>
      <p className="text-sm text-muted">
        <span className="num">
          {fmtInt(from)}–{fmtInt(to)}
        </span>{" "}
        / <span className="num">{fmtInt(total)}</span>
      </p>
      <div className="flex items-center gap-1">
        <PageButton label="Oldingi sahifa" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          <IconChevronLeft className="size-4" />
        </PageButton>
        {numbers.map((n, i) =>
          n === null ? (
            <span key={`gap-${i}`} className="hidden px-1 text-muted sm:inline" aria-hidden="true">
              …
            </span>
          ) : (
            <span key={n} className="hidden sm:inline-flex">
              <PageButton label={`${n}-sahifa`} current={n === page} onClick={() => onChange(n)}>
                <span className="num">{n}</span>
              </PageButton>
            </span>
          ),
        )}
        <span className="num px-2 text-sm text-muted sm:hidden">
          {page} / {pages}
        </span>
        <PageButton label="Keyingi sahifa" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          <IconChevronRight className="size-4" />
        </PageButton>
      </div>
    </nav>
  );
}

function PageButton({
  label,
  current,
  disabled,
  onClick,
  children,
}: {
  label: string;
  current?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={current ? "page" : undefined}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex h-9 min-w-9 items-center justify-center rounded-lg px-2 text-sm font-semibold transition",
        "disabled:cursor-not-allowed disabled:opacity-40",
        current ? "bg-primary text-primary-fg" : "text-text hover:bg-surface-2",
      )}
    >
      {children}
    </button>
  );
}

// 1 … 4 5 [6] 7 8 … 20
function pageWindow(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const result: (number | null)[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(pages - 1, page + 1);
  if (start > 2) result.push(null);
  for (let n = start; n <= end; n++) result.push(n);
  if (end < pages - 1) result.push(null);
  result.push(pages);
  return result;
}
