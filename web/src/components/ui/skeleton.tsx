import { cn } from "@/lib/cn";

// Yuklanayotgan joy shakli — spinner o'rniga: sahifa sakramaydi va kutish qisqaroq tuyuladi
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded-lg bg-surface-2", className)} />;
}
