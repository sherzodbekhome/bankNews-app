import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

// Ko'rsatkich kartasi: yorliq, katta qiymat, ixtiyoriy o'zgarish/izoh
export function Stat({
  label,
  value,
  hint,
  trend,
  icon,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  trend?: { value: ReactNode; direction: "up" | "down" | "flat" };
  icon?: ReactNode;
  className?: string;
}) {
  const trendTone = trend?.direction === "up" ? "text-success" : trend?.direction === "down" ? "text-danger" : "text-muted";
  return (
    <div className={cn("rounded-2xl border border-line bg-surface p-4 shadow-card", className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-muted">{label}</p>
        {icon && <span className="text-muted">{icon}</span>}
      </div>
      <p className="num mt-2 text-2xl font-bold text-text">{value}</p>
      {(trend || hint) && (
        <p className="mt-1 text-xs text-muted">
          {trend && <span className={cn("num font-semibold", trendTone)}>{trend.value}</span>} {hint}
        </p>
      )}
    </div>
  );
}
