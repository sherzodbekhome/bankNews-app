"use client";

import { useEffect, useState } from "react";
import { useDict } from "@/i18n/i18n-provider";
import { fill } from "@/i18n/fill";
import type { CurrencyCode } from "@/lib/config";
import { formatPercent, formatRate, formatSigned } from "@/lib/format";
import { historySeries, seriesStats, type SeriesPoint } from "@/lib/rates/derive";
import { loadCbuHistory } from "@/lib/rates/client";
import { formatStamp } from "@/lib/rates/dates";
import { isBankCurrency } from "@/lib/rates/types";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { useMarket } from "./market-provider";
import { HistoryChart } from "./history-chart";

// USD/EUR/RUB tarixi banks_data.json da bor; qolgan valyutalar uchun MB arxividan brauzerda olinadi
function useSeries(code: CurrencyCode): { series: SeriesPoint[]; loading: boolean } {
  const { data } = useMarket();
  const fromData = isBankCurrency(code) ? historySeries(data.history, code) : null;
  const [remote, setRemote] = useState<{ code: CurrencyCode; series: SeriesPoint[] } | null>(null);

  useEffect(() => {
    if (isBankCurrency(code)) return;
    let alive = true;
    loadCbuHistory(code).then((series) => alive && setRemote({ code, series }));
    return () => {
      alive = false;
    };
  }, [code]);

  if (fromData) return { series: fromData, loading: false };
  if (remote?.code === code) return { series: remote.series, loading: false };
  return { series: [], loading: true };
}

function StatTile({ label, value, tone = "text-text" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl bg-surface-2 px-4 py-3">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className={cn("num mt-1 text-lg font-bold", tone)}>{value}</p>
    </div>
  );
}

export function CurrencyHistory({ code }: { code: CurrencyCode }) {
  const dict = useDict();
  const t = dict.currencyPage;
  const { series, loading } = useSeries(code);
  const stats = seriesStats(series);
  const changeTone = !stats || stats.change === 0 ? "text-text" : stats.change > 0 ? "text-success" : "text-danger";

  return (
    <Card>
      <CardHeader title={t.historyTitle} description={fill(t.historyDesc, { code })} />
      <CardBody className="flex flex-col gap-5">
        {loading ? (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
            <Skeleton className="h-64 sm:h-72" />
          </>
        ) : stats ? (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <StatTile label={t.min} value={formatRate(stats.min)} />
              <StatTile label={t.max} value={formatRate(stats.max)} />
              <StatTile
                label={t.periodChange}
                value={`${formatSigned(stats.change)} (${formatPercent(stats.changePct)})`}
                tone={changeTone}
              />
            </div>
            <HistoryChart series={series} label={fill(t.chartLabel, { code })} unit={dict.common.sum} />
            <details className="group rounded-xl border border-line">
              <summary className="cursor-pointer rounded-xl px-4 py-3 text-sm font-semibold text-text hover:bg-surface-2">
                {t.showTable}
              </summary>
              <TableWrap className="relative max-h-80 overflow-y-auto border-t border-line">
                <Table>
                  <THead>
                    <TR className="hover:bg-transparent">
                      <TH>{t.date}</TH>
                      <TH className="text-right">{t.rate}</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {[...series].reverse().map((point) => (
                      <TR key={point.date}>
                        <TD className="num">{formatStamp(point.date)}</TD>
                        <TD className="num text-right font-semibold">{formatRate(point.value)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableWrap>
            </details>
          </>
        ) : (
          <EmptyState title={t.historyEmpty} />
        )}
      </CardBody>
    </Card>
  );
}
