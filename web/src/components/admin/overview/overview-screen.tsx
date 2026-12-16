"use client";

import Link from "next/link";
import { adminApi } from "@/lib/admin/api";
import { useAdminQuery, useNow } from "@/lib/admin/use-admin-query";
import { fmtInt, fmtTime } from "@/lib/admin/format";
import { PLATFORMS, type Overview } from "@/lib/admin/types";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Stat } from "@/components/ui/stat";
import { cn } from "@/lib/cn";
import { ErrorNotice } from "../error-notice";
import { IconRefresh } from "../icons";
import { PageHeader } from "../page-header";
import { PLATFORM_META, platformColor } from "../platform";
import { DauChart } from "./dau-chart";
import { OnlineList } from "./online-list";
import { PlatformCards } from "./platform-cards";

const LIVE_INTERVAL_MS = 30_000;

export function OverviewScreen() {
  const overview = useAdminQuery("overview", (signal) => adminApi.overview(signal), { intervalMs: LIVE_INTERVAL_MS });
  const online = useAdminQuery("online", (signal) => adminApi.online(signal), { intervalMs: LIVE_INTERVAL_MS });
  const now = useNow(15_000);
  const data = overview.data;

  const refresh = () => {
    overview.reload();
    online.reload();
  };

  return (
    <>
      <PageHeader
        title="Umumiy koʻrinish"
        description="Sayt, Telegram bot, Mini App va mobil ilovadan nechta odam foydalanayotgani — jonli."
        actions={
          <>
            <LiveBadge updatedAt={overview.updatedAt} />
            <Button variant="outline" size="sm" onClick={refresh} loading={overview.refreshing && !!data}>
              {!(overview.refreshing && data) && <IconRefresh className="size-4" />}
              Yangilash
            </Button>
          </>
        }
      />

      {overview.error ? <ErrorNotice error={overview.error} onRetry={overview.reload} className="mb-6" /> : null}

      {!(overview.error && !data) && (
        <div className="space-y-6">
          <OnlineHero overview={data} />
          <section aria-labelledby="platforms-title">
            <h2 id="platforms-title" className="sr-only">
              Platformalar boʻyicha
            </h2>
            <PlatformCards overview={data} />
          </section>

          <div className="grid gap-6 xl:grid-cols-3">
            <Card className="min-w-0 xl:col-span-2">
              <CardHeader
                title="Kunlik faol foydalanuvchilar"
                description="Oxirgi 30 kun, har kuni nechta noyob qurilma (bot — foydalanuvchi) kirgan. Toshkent vaqti."
              />
              <CardBody>{data ? <DauChart rows={data.daily} /> : <Skeleton className="h-[296px] w-full" />}</CardBody>
            </Card>

            <Card className="min-w-0">
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    Hozir online
                    <span className="num rounded-full bg-success-soft px-2 py-0.5 text-xs font-bold text-success">
                      {online.data ? fmtInt(online.data.items.length) : "…"}
                    </span>
                  </span>
                }
                description={`Oxirgi ${data?.online_window_min ?? 5} daqiqa · har 30 soniyada yangilanadi`}
              />
              <div className="pt-3 pb-2">
                {online.error ? (
                  <div className="px-5">
                    <ErrorNotice error={online.error} onRetry={online.reload} />
                  </div>
                ) : (
                  <OnlineList items={online.data?.items} now={now} loading={online.loading} />
                )}
              </div>
            </Card>
          </div>

          <Totals overview={data} />
        </div>
      )}
    </>
  );
}

function LiveBadge({ updatedAt }: { updatedAt: number | null }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs text-muted">
      <span aria-hidden="true" className="relative inline-flex size-2">
        <span className="absolute inset-0 animate-ping rounded-full bg-success opacity-60" />
        <span className="relative size-2 rounded-full bg-success" />
      </span>
      Jonli
      {updatedAt && <span className="num">· {fmtTime(updatedAt)}</span>}
    </span>
  );
}

// Bosh raqam: hozir online (barcha platformalar) + platformalar ulushi ingichka segmentli chiziqda
function OnlineHero({ overview }: { overview: Overview | undefined }) {
  if (!overview) {
    return (
      <Card className="p-5">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-3 h-12 w-24" />
        <Skeleton className="mt-4 h-2 w-full" />
      </Card>
    );
  }
  const total = PLATFORMS.reduce((sum, p) => sum + overview.platforms[p].online, 0);
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div aria-live="polite" aria-atomic="true">
          <p className="text-sm font-semibold text-muted">Hozir online</p>
          <p className="mt-1 text-5xl font-bold tracking-tight text-text">{fmtInt(overview.totals.online)}</p>
          <p className="mt-1 text-xs text-muted">oxirgi {overview.online_window_min} daqiqada faol noyob qurilma</p>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          <HeroFigure label="Bugun" value={overview.totals.today} hint="noyob qurilma" />
          <HeroFigure label="Roʻyxatdan oʻtgan" value={overview.totals.registered_users} hint="sayt hisoblari" />
          <HeroFigure label="Bot foydalanuvchilari" value={overview.totals.bot_users} hint="/start bosganlar" />
        </dl>
      </div>
      {total > 0 && (
        <div className="mt-5">
          <div
            role="img"
            aria-label={`Online ulushi: ${PLATFORMS.map((p) => `${PLATFORM_META[p].label} ${overview.platforms[p].online}`).join(", ")}`}
            className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full"
          >
            {PLATFORMS.filter((p) => overview.platforms[p].online > 0).map((p) => (
              <span
                key={p}
                className="h-full first:rounded-l-full last:rounded-r-full"
                style={{ width: `${(overview.platforms[p].online / total) * 100}%`, backgroundColor: platformColor(p) }}
                title={`${PLATFORM_META[p].label}: ${overview.platforms[p].online}`}
              />
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">Platformalar boʻyicha online (bir qurilma bir nechta platformada boʻlishi mumkin)</p>
        </div>
      )}
    </Card>
  );
}

function HeroFigure({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-muted">{label}</dt>
      <dd className="mt-0.5 text-2xl font-bold text-text">
        {fmtInt(value)} <span className="text-xs font-normal text-muted">{hint}</span>
      </dd>
    </div>
  );
}

function Totals({ overview }: { overview: Overview | undefined }) {
  const items = [
    { label: "Faol ogohlantirishlar", value: overview?.totals.active_alerts, hint: "kurs ogohlantirishlari", href: null },
    { label: "Portfellar", value: overview?.totals.portfolios, hint: "boʻsh boʻlmagan", href: null },
    { label: "Bloklanganlar", value: overview?.totals.blocked, hint: "roʻyxatni ochish", href: "/admin/foydalanuvchilar/?status=blocked" },
  ];
  return (
    <section aria-labelledby="totals-title">
      <h2 id="totals-title" className="mb-3 text-base font-bold text-text">
        Jami koʻrsatkichlar
      </h2>
      <ul className="grid gap-4 sm:grid-cols-3">
        {items.map((item) => (
          <li key={item.label}>
            {item.value === undefined ? (
              <Skeleton className="h-[104px] w-full rounded-2xl" />
            ) : item.href ? (
              <Link href={item.href} className={cn("block rounded-2xl transition hover:-translate-y-0.5")}>
                <Stat label={item.label} value={fmtInt(item.value)} hint={item.hint} className="hover:border-primary/40" />
              </Link>
            ) : (
              <Stat label={item.label} value={fmtInt(item.value)} hint={item.hint} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
