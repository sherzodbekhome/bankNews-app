"use client";

import { Area, AreaChart, CartesianGrid, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatNumber, formatRate } from "@/lib/format";
import { formatShortDate, formatStamp } from "@/lib/rates/dates";
import type { SeriesPoint } from "@/lib/rates/derive";

// 30 kunlik MB kursi: bitta seriya (shuning uchun legend yo'q — sarlavha nimani ko'rsatishini aytadi).
// Ranglar dataviz qoidasi bo'yicha tekshirilgan: yorug' #257de0, qorong'i #338ced (sirtga nisbatan ≥ 3:1).
// Matnlar (o'qlar, tooltip) seriya rangida emas, matn tokenlarida.

type TooltipPayload = { payload?: SeriesPoint }[];

function ChartTooltip({ active, payload, unit }: { active?: boolean; payload?: TooltipPayload; unit: string }) {
  const point = active ? payload?.[0]?.payload : undefined;
  if (!point) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-sm shadow-card">
      <p className="num font-bold text-text">
        {formatRate(point.value)} <span className="font-medium text-muted">{unit}</span>
      </p>
      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
        <span aria-hidden="true" className="inline-block h-0.5 w-3 rounded bg-[var(--chart-line)]" />
        <span className="num">{formatStamp(point.date)}</span>
      </p>
    </div>
  );
}

function axisTick(value: number): string {
  return value >= 1000 ? formatNumber(value) : formatNumber(value, value >= 100 ? 1 : 2);
}

export function HistoryChart({ series, label, unit }: { series: SeriesPoint[]; label: string; unit: string }) {
  const last = series[series.length - 1];
  return (
    <div className="h-64 w-full [--chart-line:#257de0] sm:h-72 dark:[--chart-line:#338ced]" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={series} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="history-wash" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-line)" stopOpacity={0.14} />
              <stop offset="100%" stopColor="var(--chart-line)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--line)" strokeWidth={1} vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={formatShortDate}
            tick={{ fill: "var(--muted)", fontSize: 12 }}
            tickLine={false}
            axisLine={{ stroke: "var(--line)" }}
            minTickGap={24}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={["auto", "auto"]}
            tickFormatter={axisTick}
            tick={{ fill: "var(--muted)", fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            width={64}
            tickCount={5}
          />
          <Tooltip
            content={<ChartTooltip unit={unit} />}
            cursor={{ stroke: "var(--muted)", strokeWidth: 1 }}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke="var(--chart-line)"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="url(#history-wash)"
            isAnimationActive={false}
            activeDot={{ r: 5, fill: "var(--chart-line)", stroke: "var(--surface)", strokeWidth: 2 }}
            dot={false}
          />
          {last && <ReferenceDot x={last.date} y={last.value} r={4} fill="var(--chart-line)" stroke="var(--surface)" strokeWidth={2} />}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
