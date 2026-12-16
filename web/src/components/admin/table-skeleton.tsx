import { Skeleton } from "@/components/ui/skeleton";

// Jadval yuklanayotganda: haqiqiy jadval o'lchamidagi joy — sahifa sakramaydi
export function TableSkeleton({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <div className="divide-y divide-line" role="status" aria-label="Yuklanmoqda">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex items-center gap-4 px-4 py-3.5">
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton key={c} className={c === 0 ? "h-4 w-40 shrink-0" : "h-4 flex-1"} />
          ))}
        </div>
      ))}
    </div>
  );
}
