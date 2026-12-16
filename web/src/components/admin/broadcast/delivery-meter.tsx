import { fmtInt } from "@/lib/admin/format";
import { cn } from "@/lib/cn";

// Yuborish natijasi: yetkazilgan (yashil) + xato (qizil) / jami. Holat ranglari doim yozuv bilan birga.
export function DeliveryMeter({
  sent,
  failed,
  total,
  compact = false,
  label = "Yuborish jarayoni",
}: {
  sent: number;
  failed: number;
  total: number;
  compact?: boolean;
  label?: string;
}) {
  const done = sent + failed;
  const percent = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const sentWidth = total > 0 ? (sent / total) * 100 : 0;
  const failedWidth = total > 0 ? (failed / total) * 100 : 0;
  return (
    <div className={cn("min-w-0", compact ? "w-40" : "w-full")}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={`${fmtInt(sent)} ta yetkazildi, ${fmtInt(failed)} ta xato, jami ${fmtInt(total)}`}
        className={cn("flex w-full gap-0.5 overflow-hidden rounded-full bg-surface-2", compact ? "h-1.5" : "h-2.5")}
      >
        {sent > 0 && <span className="h-full rounded-l-full bg-success transition-[width]" style={{ width: `${sentWidth}%` }} />}
        {failed > 0 && <span className="h-full bg-danger transition-[width]" style={{ width: `${failedWidth}%` }} />}
      </div>
      <p className={cn("mt-1 flex flex-wrap gap-x-3 text-xs text-muted", compact && "gap-x-2")}>
        <span>
          <span className="num font-semibold text-text">{fmtInt(sent)}</span> yetkazildi
        </span>
        {failed > 0 && (
          <span>
            <span className="num font-semibold text-danger">{fmtInt(failed)}</span> xato
          </span>
        )}
        <span>
          / <span className="num">{fmtInt(total)}</span>
          {!compact && <> · {percent}%</>}
        </span>
      </p>
    </div>
  );
}
