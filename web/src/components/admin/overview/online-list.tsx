"use client";

import Link from "next/link";
import { PLATFORMS, type OnlineItem, type Platform } from "@/lib/admin/types";
import { fmtAgo, fmtInt } from "@/lib/admin/format";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { PLATFORM_META, PlatformKey } from "../platform";

// "Hozir online" ro'yxati: oxirgi 5 daqiqada faol qurilmalar (yangi birinchi).
// Kirgan foydalanuvchi bo'lsa — ismi va uning sahifasiga havola; mehmon — qurilma ID si.

const DEVICE_LABEL: Record<string, string> = { mobile: "telefon", desktop: "kompyuter" };

export function OnlineList({ items, now, loading }: { items: OnlineItem[] | undefined; now: number; loading: boolean }) {
  if (loading && !items) {
    return (
      <ul className="divide-y divide-line" aria-label="Yuklanmoqda">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="flex items-center gap-3 px-5 py-3">
            <Skeleton className="size-2.5 rounded-full" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-3 w-16" />
          </li>
        ))}
      </ul>
    );
  }
  if (!items || items.length === 0) {
    return (
      <EmptyState
        title="Hozir hech kim online emas"
        description="Oxirgi 5 daqiqada sayt, bot yoki ilovaga kirgan qurilma yoʻq. Roʻyxat har 30 soniyada yangilanadi."
      />
    );
  }

  const counts = PLATFORMS.map((p) => ({ platform: p, count: items.filter((item) => item.platform === p).length })).filter(
    (c) => c.count > 0,
  );

  return (
    <div>
      <p className="flex flex-wrap gap-x-3 gap-y-1 px-5 pb-2 text-xs text-muted">
        {counts.map(({ platform, count }) => (
          <span key={platform} className="inline-flex items-center gap-1.5">
            <PlatformKey platform={platform} />
            {PLATFORM_META[platform].short} <span className="num font-semibold text-text">{fmtInt(count)}</span>
          </span>
        ))}
      </p>
      {/* xl da grafik yonida turadi — balandligi grafik kartasiga yaqin, qolgani ichida aylanadi */}
      <ul className="max-h-[26rem] divide-y divide-line overflow-y-auto border-t border-line xl:max-h-[18rem]">
        {items.map((item) => (
          <OnlineRow key={`${item.platform}:${item.visitor_id}`} item={item} now={now} />
        ))}
      </ul>
    </div>
  );
}

function OnlineRow({ item, now }: { item: OnlineItem; now: number }) {
  const meta = PLATFORM_META[item.platform as Platform] ?? { short: item.platform, label: item.platform };
  const details = [item.last_path, item.device && (DEVICE_LABEL[item.device] ?? item.device), item.lang?.toUpperCase()]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="flex items-start gap-3 px-5 py-2.5">
      <span className="mt-1.5" title={meta.label}>
        <PlatformKey platform={item.platform} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">
          {item.user ? (
            <Link
              href={`/admin/foydalanuvchilar/?uid=${encodeURIComponent(item.user.uid)}`}
              className="font-semibold text-text hover:text-primary hover:underline"
            >
              {item.user.name || item.user.username || item.user.email || item.user.uid}
            </Link>
          ) : (
            <span className="text-muted">
              Mehmon <span className="font-mono text-xs">{item.visitor_id.slice(-6)}</span>
            </span>
          )}
          <span className="ml-1.5 text-xs text-muted">{meta.short}</span>
        </p>
        {details && <p className="truncate text-xs text-muted">{details}</p>}
      </div>
      <span className="shrink-0 text-xs whitespace-nowrap text-muted">{fmtAgo(item.last_seen, now)}</span>
    </li>
  );
}
