import Link from "next/link";
import { PLATFORMS, type Overview, type Platform, type PlatformCounts } from "@/lib/admin/types";
import { fmtInt } from "@/lib/admin/format";
import { Skeleton } from "@/components/ui/skeleton";
import { IconChevronRight } from "../icons";
import { PLATFORM_META, PlatformKey, platformColor } from "../platform";

// Egasining asosiy savoli: har platformadan nechta odam foydalanyapti.
// Har karta: hozir online, bugun (katta raqam), 7 kun, 30 kun, jami + shu platforma foydalanuvchilariga havola.

export function PlatformCards({ overview }: { overview: Overview | undefined }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Platformalar">
      {PLATFORMS.map((platform) => (
        <li key={platform}>
          {overview ? (
            <PlatformCard platform={platform} counts={overview.platforms[platform]} windowMin={overview.online_window_min} />
          ) : (
            <PlatformCardSkeleton />
          )}
        </li>
      ))}
    </ul>
  );
}

function PlatformCard({ platform, counts, windowMin }: { platform: Platform; counts: PlatformCounts; windowMin: number }) {
  const meta = PLATFORM_META[platform];
  const isBot = platform === "tg_bot";
  return (
    <article className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-card">
      {/* Platforma rangi — identifikatsiya belgisi (matn emas) */}
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: platformColor(platform) }} />
      <header className="min-w-0">
        <h3 className="flex items-center gap-2 truncate text-sm font-bold text-text">
          <PlatformKey platform={platform} />
          {meta.label}
        </h3>
        <p className="mt-0.5 truncate text-xs text-muted" title={meta.hint}>
          {meta.hint}
        </p>
      </header>

      <div className="mt-4 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="text-4xl font-bold tracking-tight text-text">{fmtInt(counts.today)}</p>
          <p className="mt-0.5 text-xs text-muted">{isBot ? "bugun yozgan foydalanuvchi" : "bugun kirgan noyob qurilma"}</p>
        </div>
        <OnlinePill count={counts.online} windowMin={windowMin} />
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3">
        <MiniStat label="7 kun" value={counts.week} />
        <MiniStat label="30 kun" value={counts.month} />
        <MiniStat label="Jami" value={counts.total} />
      </dl>

      <Link
        href={`/admin/foydalanuvchilar/?platform=${platform}`}
        className="mt-3 inline-flex items-center gap-1 self-start rounded-md text-xs font-semibold text-primary hover:underline"
      >
        Foydalanuvchilarni koʻrish
        <IconChevronRight className="size-3.5" />
        <span className="sr-only">({meta.label})</span>
      </Link>
    </article>
  );
}

function OnlinePill({ count, windowMin }: { count: number; windowMin: number }) {
  const live = count > 0;
  return (
    <span
      title={`Oxirgi ${windowMin} daqiqada faol`}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-xs font-semibold text-text"
    >
      <span aria-hidden="true" className="relative inline-flex size-2">
        {live && <span className="absolute inset-0 animate-ping rounded-full bg-success opacity-60" />}
        <span className={live ? "relative size-2 rounded-full bg-success" : "relative size-2 rounded-full bg-muted/50"} />
      </span>
      <span className="num">{fmtInt(count)}</span> online
    </span>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="num mt-0.5 truncate text-base font-semibold text-text">{fmtInt(value)}</dd>
    </div>
  );
}

function PlatformCardSkeleton() {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="mt-2 h-3 w-40" />
      <Skeleton className="mt-5 h-9 w-20" />
      <div className="mt-5 grid grid-cols-3 gap-2">
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
      </div>
    </div>
  );
}
