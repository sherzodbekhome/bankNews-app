import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

// Keng jadvallar kichik ekranda gorizontal suriladi (sahifa emas, faqat jadval).
// "relative": jadval ichidagi sr-only elementlar shu blokka nisbatan joylashadi — aks holda sahifani kengaytiradi
export function TableWrap({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("relative w-full overflow-x-auto", className)} {...rest} />;
}

export function Table({ className, ...rest }: HTMLAttributes<HTMLTableElement>) {
  return <table className={cn("w-full border-collapse text-sm", className)} {...rest} />;
}

export function THead({ className, ...rest }: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn("bg-surface-2/70 text-left text-xs font-semibold uppercase tracking-wide text-muted", className)} {...rest} />;
}

export function TBody({ className, ...rest }: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn("divide-y divide-line", className)} {...rest} />;
}

export function TR({ className, ...rest }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn("transition hover:bg-surface-2/50", className)} {...rest} />;
}

export function TH({ className, ...rest }: ThHTMLAttributes<HTMLTableCellElement>) {
  return <th scope="col" className={cn("px-4 py-3 whitespace-nowrap", className)} {...rest} />;
}

export function TD({ className, ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("px-4 py-3 align-middle", className)} {...rest} />;
}

// Saralanadigan ustun sarlavhasi: aria-sort bilan ekran o'quvchilarga ham tushunarli
export function SortHeader({
  children,
  active,
  direction,
  onClick,
  className,
}: {
  children: ReactNode;
  active: boolean;
  direction: "asc" | "desc";
  onClick: () => void;
  className?: string;
}) {
  return (
    <th scope="col" aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : "none"} className={cn("px-4 py-3 whitespace-nowrap", className)}>
      <button type="button" onClick={onClick} className="inline-flex items-center gap-1 uppercase hover:text-text">
        {children}
        <span aria-hidden="true" className={cn("text-[10px]", !active && "opacity-30")}>
          {active && direction === "asc" ? "▲" : "▼"}
        </span>
      </button>
    </th>
  );
}
