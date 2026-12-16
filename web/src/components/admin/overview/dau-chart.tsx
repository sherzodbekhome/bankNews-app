"use client";

import { useCallback, useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { PLATFORMS, type DailyRow, type Platform } from "@/lib/admin/types";
import { fmtDayLong, fmtDayShort, fmtInt } from "@/lib/admin/format";
import { formatNumber } from "@/lib/format";
import { Segmented } from "@/components/ui/segmented";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { PLATFORM_META, PlatformKey, platformColor } from "../platform";

// 30 kunlik kunlik faol foydalanuvchilar (DAU), 4 platforma — ko'p chiziqli grafik.
// Dataviz qoidalari: 2px chiziq, yagona y o'qi, ingichka to'r, legend (bosib yashirish) + chiziq oxirida
// yorliq (4 seriya — rang yolg'iz qolmasin), kursor bilan kun tanlash (tooltip barcha seriyalar bilan),
// klaviatura (← → Home End) va jadval ko'rinishi (grafikning ochiq "egizagi").
// Platformalar yig'indisi "noyob odamlar" emas (bir odam 2 platformada bo'lishi mumkin) — shuning uchun
// ustma-ust (stacked) emas, alohida chiziqlar.

const PLOT_HEIGHT = 240;
const AXIS_BAND = 28; // x o'qi yozuvlari uchun joy — konteyner balandligiga kiradi (ichki scroll bo'lmasin)
const TOP = 12;
const LEFT = 44;
const LABEL_GAP = 16; // chiziq oxiridagi yorliqlar orasidagi eng kam masofa

type View = "chart" | "table";

export function DauChart({ rows }: { rows: DailyRow[] }) {
  const [view, setView] = useState<View>("chart");
  const [hidden, setHidden] = useState<Platform[]>([]);
  const visible = PLATFORMS.filter((p) => !hidden.includes(p));

  const toggle = (platform: Platform) => {
    setHidden((list) => {
      if (list.includes(platform)) return list.filter((p) => p !== platform);
      // Hammasini yashirib bo'lmaydi — bo'sh grafik hech narsa aytmaydi
      if (PLATFORMS.length - list.length <= 1) return list;
      return [...list, platform];
    });
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap gap-1.5" aria-label="Platformalar (bosib yashirish/koʻrsatish)">
          {PLATFORMS.map((platform) => {
            const on = !hidden.includes(platform);
            return (
              <li key={platform}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(platform)}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-xs font-semibold transition",
                    on ? "border-line bg-surface text-text" : "border-dashed border-line bg-transparent text-muted line-through",
                  )}
                >
                  <PlatformKey platform={platform} shape="line" className={on ? "" : "opacity-40"} />
                  {PLATFORM_META[platform].short}
                </button>
              </li>
            );
          })}
        </ul>
        <Segmented<View>
          label="Koʻrinish"
          value={view}
          onChange={setView}
          options={[
            { value: "chart", label: "Grafik" },
            { value: "table", label: "Jadval" },
          ]}
        />
      </div>
      {view === "chart" ? <LinePlot rows={rows} visible={visible} /> : <DauTable rows={rows} />}
    </div>
  );
}

// ── Grafik ───────────────────────────────────────────────────────────────────

function useElementWidth() {
  const [width, setWidth] = useState(0);
  const ref = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

// Toza bo'linmalar: 0, 5, 10, 15 … (1/2/5 × 10^n qadam)
function niceScale(max: number, count = 4): { max: number; ticks: number[] } {
  if (max <= 0) return { max: 4, ticks: [0, 1, 2, 3, 4] };
  const rough = max / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v));
  return { max: top, ticks };
}

function tickText(value: number): string {
  return value >= 10_000 ? `${formatNumber(value / 1000, value % 1000 ? 1 : 0)} ming` : formatNumber(value);
}

// Oxirgi nuqta yorliqlari bir-birini bosmasin: y bo'yicha saralab, kamida LABEL_GAP oraliq
function spreadLabels(items: { platform: Platform; y: number }[], minY: number, maxY: number) {
  const sorted = [...items].sort((a, b) => a.y - b.y).map((item) => ({ ...item, labelY: item.y }));
  for (let i = 1; i < sorted.length; i++) {
    sorted[i].labelY = Math.max(sorted[i].labelY, sorted[i - 1].labelY + LABEL_GAP);
  }
  const overflow = sorted.length ? sorted[sorted.length - 1].labelY - maxY : 0;
  if (overflow > 0) sorted.forEach((item) => (item.labelY -= overflow));
  if (sorted.length && sorted[0].labelY < minY) {
    const shift = minY - sorted[0].labelY;
    sorted.forEach((item) => (item.labelY += shift));
  }
  return sorted;
}

function LinePlot({ rows, visible }: { rows: DailyRow[]; visible: Platform[] }) {
  const [containerRef, width] = useElementWidth();
  const [active, setActive] = useState<number | null>(null);
  const [keyboard, setKeyboard] = useState(false);
  const describedBy = useId();

  const wide = width >= 560;
  const right = wide ? 96 : 16;
  const plotW = Math.max(0, width - LEFT - right);
  const n = rows.length;

  const scale = useMemo(() => {
    const max = Math.max(0, ...rows.flatMap((row) => visible.map((p) => row[p] ?? 0)));
    return niceScale(max);
  }, [rows, visible]);

  if (n === 0) return null;

  const x = (i: number) => LEFT + (n === 1 ? plotW / 2 : (i * plotW) / (n - 1));
  const y = (v: number) => TOP + PLOT_HEIGHT - (v / scale.max) * PLOT_HEIGHT;
  const totalHeight = TOP + PLOT_HEIGHT + AXIS_BAND;

  // x yozuvlari: bir-biriga tegmasligi uchun har k-kun, oxirgi kundan hisoblab (eng yangi kun doim yoziladi)
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 52))));
  const xTicks = rows.map((row, i) => ({ i, day: row.day })).filter(({ i }) => (n - 1 - i) % every === 0);

  const last = n - 1;
  const labels = wide
    ? spreadLabels(
        visible.map((platform) => ({ platform, y: y(rows[last][platform] ?? 0) })),
        TOP + 6,
        TOP + PLOT_HEIGHT - 2,
      )
    : [];

  const indexFromPointer = (event: PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - box.left;
    const index = n === 1 ? 0 : Math.round((px / box.width) * (n - 1));
    return Math.min(last, Math.max(0, index));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = active ?? last;
    const moves: Record<string, number> = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: last };
    if (event.key in moves) {
      event.preventDefault();
      setKeyboard(true);
      setActive(Math.min(last, Math.max(0, moves[event.key])));
    } else if (event.key === "Escape") {
      setActive(null);
    }
  };

  const activeRow = active !== null ? rows[active] : null;
  const tooltipLeft = active !== null ? x(active) : 0;
  const flip = tooltipLeft > width - 200;

  return (
    <div
      ref={containerRef}
      className="relative w-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4"
      style={{ height: totalHeight }}
      tabIndex={0}
      role="group"
      aria-roledescription="grafik"
      aria-label="Kunlik faol foydalanuvchilar, oxirgi 30 kun"
      aria-describedby={describedBy}
      onKeyDown={onKeyDown}
      onFocus={() => {
        setKeyboard(true);
        setActive((value) => value ?? last);
      }}
      onBlur={() => {
        setKeyboard(false);
        setActive(null);
      }}
    >
      <p id={describedBy} className="sr-only">
        Kunlarni ← va → tugmalari bilan tanlang. Barcha qiymatlar «Jadval» koʻrinishida ham bor.
      </p>
      {width > 0 && (
        <svg width={width} height={totalHeight} className="block overflow-visible" aria-hidden="true">
          {/* To'r: ingichka, tutash, fonga yaqin rang */}
          {scale.ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={LEFT}
                x2={LEFT + plotW}
                y1={y(tick)}
                y2={y(tick)}
                stroke={tick === 0 ? "var(--muted)" : "var(--line)"}
                strokeOpacity={tick === 0 ? 0.45 : 1}
                strokeWidth={1}
                shapeRendering="crispEdges"
              />
              <text x={LEFT - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="num fill-muted text-[11px]">
                {tickText(tick)}
              </text>
            </g>
          ))}
          {xTicks.map(({ i, day }) => (
            <text key={day} x={x(i)} y={TOP + PLOT_HEIGHT + 18} textAnchor="middle" className="num fill-muted text-[11px]">
              {fmtDayShort(day)}
            </text>
          ))}

          {/* Kursor chizig'i chiziqlar ostida */}
          {active !== null && (
            <line x1={x(active)} x2={x(active)} y1={TOP} y2={TOP + PLOT_HEIGHT} stroke="var(--muted)" strokeOpacity={0.6} strokeWidth={1} />
          )}

          {visible.map((platform) => (
            <path
              key={platform}
              d={rows.map((row, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(row[platform] ?? 0).toFixed(1)}`).join("")}
              fill="none"
              stroke={platformColor(platform)}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}

          {/* Oxirgi nuqta: 8px nuqta + 2px fon halqasi */}
          {visible.map((platform) => (
            <circle
              key={platform}
              cx={x(last)}
              cy={y(rows[last][platform] ?? 0)}
              r={4}
              fill={platformColor(platform)}
              stroke="var(--surface)"
              strokeWidth={2}
            />
          ))}

          {labels.map(({ platform, y: pointY, labelY }) => (
            <g key={platform}>
              {Math.abs(labelY - pointY) > 3 && (
                <line x1={x(last) + 6} y1={pointY} x2={x(last) + 12} y2={labelY} stroke="var(--muted)" strokeOpacity={0.6} strokeWidth={1} />
              )}
              <text x={x(last) + 14} y={labelY} dy="0.32em" className="text-[11px]">
                <tspan className="num fill-text font-semibold">{fmtInt(rows[last][platform] ?? 0)}</tspan>
                <tspan className="fill-muted"> {PLATFORM_META[platform].short}</tspan>
              </text>
            </g>
          ))}

          {active !== null &&
            visible.map((platform) => (
              <circle
                key={platform}
                cx={x(active)}
                cy={y(rows[active][platform] ?? 0)}
                r={4.5}
                fill={platformColor(platform)}
                stroke="var(--surface)"
                strokeWidth={2}
              />
            ))}

          {/* Sichqoncha/barmoq uchun butun maydon — chiziqqa aniq tegish shart emas */}
          <rect
            x={LEFT}
            y={TOP}
            width={plotW}
            height={PLOT_HEIGHT}
            fill="transparent"
            style={{ touchAction: "pan-y" }}
            onPointerMove={(e) => {
              setKeyboard(false);
              setActive(indexFromPointer(e));
            }}
            onPointerDown={(e) => setActive(indexFromPointer(e))}
            onPointerLeave={() => setActive(null)}
          />
        </svg>
      )}

      {activeRow && (
        <div
          className="pointer-events-none absolute top-1 z-10 w-48 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm shadow-card"
          style={flip ? { left: Math.max(0, tooltipLeft - 12 - 192) } : { left: tooltipLeft + 12 }}
        >
          <p className="mb-1.5 text-xs font-semibold text-muted">{fmtDayLong(activeRow.day, true)}</p>
          <ul className="space-y-1">
            {visible.map((platform) => (
              <li key={platform} className="flex items-center gap-2">
                <PlatformKey platform={platform} shape="line" />
                <span className="num font-bold text-text">{fmtInt(activeRow[platform] ?? 0)}</span>
                <span className="truncate text-xs text-muted">{PLATFORM_META[platform].label}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Klaviatura bilan tanlanganda ekran o'quvchiga qiymatlar o'qiladi */}
      <p className="sr-only" aria-live="polite">
        {keyboard && activeRow
          ? `${fmtDayLong(activeRow.day, true)}: ${visible.map((p) => `${PLATFORM_META[p].label} ${fmtInt(activeRow[p] ?? 0)}`).join(", ")}`
          : ""}
      </p>
    </div>
  );
}

// ── Jadval ko'rinishi ────────────────────────────────────────────────────────

function DauTable({ rows }: { rows: DailyRow[] }) {
  const newestFirst = [...rows].reverse();
  return (
    <TableWrap className="relative max-h-[288px] overflow-y-auto rounded-xl border border-line">
      <Table>
        <caption className="sr-only">Kunlik faol foydalanuvchilar, platformalar boʻyicha</caption>
        <THead className="sticky top-0 bg-surface-2">
          <tr>
            <TH>Kun</TH>
            {PLATFORMS.map((p) => (
              <TH key={p} className="text-right">
                <span className="inline-flex items-center gap-1.5">
                  <PlatformKey platform={p} shape="line" />
                  {PLATFORM_META[p].short}
                </span>
              </TH>
            ))}
          </tr>
        </THead>
        <TBody>
          {newestFirst.map((row) => (
            <TR key={row.day}>
              <TD className="whitespace-nowrap">{fmtDayLong(row.day, true)}</TD>
              {PLATFORMS.map((p) => (
                <TD key={p} className="num text-right">
                  {fmtInt(row[p] ?? 0)}
                </TD>
              ))}
            </TR>
          ))}
        </TBody>
      </Table>
    </TableWrap>
  );
}
