"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { formatNumber } from "@/lib/format";
import { TROY_OUNCE_G } from "@/lib/calc/convert";
import { formatStamp } from "@/lib/rates/dates";
import { metalCodes } from "@/lib/rates/derive";
import type { MetalCode } from "@/lib/rates/types";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { NumberField, ResultTile, readNumber } from "./calculator/calc-ui";
import { ChangeIndicator } from "./change-indicator";
import { CurrencyBadge } from "./currency-badge";
import { useMarket } from "./market-provider";

type Unit = "gram" | "ounce";

// Jahon narxi troy unsiyada (31,1 g) beriladi; odamlar grammda o'ylaydi — shuning uchun gramm birinchi
function MetalCard({ code, unit }: { code: MetalCode; unit: Unit }) {
  const { dict } = useI18n();
  const t = dict.metalsPage;
  const { data, cbu } = useMarket();
  const quote = data.metals[code];
  const usdRate = cbu.USD?.rate ?? null;
  if (!quote) return null;
  const usd = unit === "gram" ? quote.usd / TROY_OUNCE_G : quote.usd;
  return (
    <Card>
      <CardBody className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <CurrencyBadge code={code} />
          <div className="min-w-0">
            <h2 className="font-semibold text-text">{dict.metalNames[code]}</h2>
            <p className="text-xs text-muted">{unit === "gram" ? t.perGram : t.perOunce}</p>
          </div>
        </div>
        <div>
          <p className="num text-2xl font-bold text-text">{usdRate ? `${formatNumber(usd * usdRate)} ${dict.common.sum}` : "—"}</p>
          <p className="num text-sm text-muted">${formatNumber(usd, 2)}</p>
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-line pt-3 text-sm">
          <span className="text-muted">{t.dayChange}</span>
          <ChangeIndicator diff={quote.change} showPct={false} unit="%" />
        </div>
      </CardBody>
    </Card>
  );
}

function MetalValueCalculator({ codes }: { codes: MetalCode[] }) {
  const { dict } = useI18n();
  const t = dict.metalsPage;
  const { data, cbu } = useMarket();
  const [metal, setMetal] = useState<MetalCode>(codes[0]);
  const [weight, setWeight] = useState("10");
  const grams = readNumber(weight, (value) => value > 0 && value <= 1e7);
  const quote = data.metals[metal];
  const usdRate = cbu.USD?.rate ?? null;
  const usd = grams.ok && quote ? (quote.usd / TROY_OUNCE_G) * grams.value : null;

  return (
    <Card>
      <CardHeader title={t.calcTitle} />
      <CardBody className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="metal-select" className="text-sm font-semibold text-text">
              {t.metal}
            </label>
            <Select id="metal-select" value={metal} onChange={(event) => setMetal(event.target.value as MetalCode)}>
              {codes.map((code) => (
                <option key={code} value={code}>
                  {dict.metalNames[code]}
                </option>
              ))}
            </Select>
          </div>
          <NumberField label={t.weight} value={weight} onChange={setWeight} error={grams.ok ? undefined : dict.calc.invalid} />
        </div>
        <div className="flex flex-col gap-3" aria-live="polite">
          <ResultTile label={t.value} value={usd !== null && usdRate ? `${formatNumber(usd * usdRate)} ${dict.common.sum}` : "—"} emphasis />
          <ResultTile label="USD" value={usd !== null ? `$${formatNumber(usd, 2)}` : "—"} />
        </div>
      </CardBody>
    </Card>
  );
}

export function MetalsBoard() {
  const { dict } = useI18n();
  const t = dict.metalsPage;
  const { data } = useMarket();
  const [unit, setUnit] = useState<Unit>("gram");
  const codes = metalCodes(data);

  if (!codes.length) {
    return (
      <Card>
        <EmptyState title={t.empty} />
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented<Unit>
          label={t.unitLabel}
          value={unit}
          onChange={setUnit}
          options={[
            { value: "gram", label: t.gram },
            { value: "ounce", label: t.ounce },
          ]}
        />
        {data.metals_updated && (
          <p className="text-sm text-muted">
            {t.updated}: <time dateTime={data.metals_updated} className="num font-medium text-text">{formatStamp(data.metals_updated)}</time>
          </p>
        )}
      </div>
      <div role="tabpanel" aria-label={unit === "gram" ? t.gram : t.ounce} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {codes.map((code) => (
          <MetalCard key={code} code={code} unit={unit} />
        ))}
      </div>
      <MetalValueCalculator codes={codes} />
    </div>
  );
}
