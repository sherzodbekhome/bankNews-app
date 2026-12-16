"use client";

import { useId, useState } from "react";
import { useDict } from "@/i18n/i18n-provider";
import { deposit } from "@/lib/calc/deposit";
import { MAX_ANNUAL_RATE, validTerm } from "@/lib/calc/loan";
import { formatPercent } from "@/lib/format";
import { Card, CardBody } from "@/components/ui/card";
import { money, NumberField, readNumber, ResultTile, SplitBar } from "./calc-ui";
import { RateCompare } from "./rate-compare";

export function DepositCalculator() {
  const dict = useDict();
  const t = dict.calc;
  const d = t.deposit;
  const sum = dict.common.sum;
  const checkId = useId();
  const [amountRaw, setAmount] = useState("10 000 000");
  const [monthsRaw, setMonths] = useState("12");
  const [rateRaw, setRate] = useState("22");
  const [capitalize, setCapitalize] = useState(true);

  const amount = readNumber(amountRaw, (value) => value > 0);
  const months = readNumber(monthsRaw, (value) => validTerm(value));
  const rate = readNumber(rateRaw, (value) => value >= 0 && value <= MAX_ANNUAL_RATE);
  const valid = amount.ok && months.ok && rate.ok;
  const result = valid ? deposit({ principal: amount.value, months: months.value, annualRate: rate.value, capitalize }) : null;

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardBody className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="flex flex-col gap-4">
            <NumberField label={d.amount} value={amountRaw} onChange={setAmount} error={amount.ok ? undefined : t.invalid} />
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField label={t.termMonths} value={monthsRaw} onChange={setMonths} error={months.ok ? undefined : t.termHint} />
              <NumberField label={t.annualRate} value={rateRaw} onChange={setRate} error={rate.ok ? undefined : t.invalid} />
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-line p-3">
              <input
                id={checkId}
                type="checkbox"
                checked={capitalize}
                onChange={(event) => setCapitalize(event.target.checked)}
                className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]"
                aria-describedby={`${checkId}-hint`}
              />
              <div>
                <label htmlFor={checkId} className="text-sm font-semibold text-text">
                  {d.capitalize}
                </label>
                <p id={`${checkId}-hint`} className="text-xs text-muted">
                  {d.capitalizeHint}
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-4" aria-live="polite">
            <h3 className="sr-only">{t.resultTitle}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <ResultTile label={d.total} value={money(result?.total, sum)} emphasis />
              <ResultTile label={d.profit} value={result ? `+${money(result.profit, sum)}` : "—"} />
              <ResultTile label={d.effective} value={result ? formatPercent(result.effectiveAnnual * 100, 2, false) : "—"} />
            </div>
            {result && (
              <SplitBar
                label={d.total}
                parts={[
                  { label: d.amount.replace(/,.*$/, ""), value: amount.value, tone: "a" },
                  { label: d.profit, value: result.profit, tone: "b" },
                ]}
              />
            )}
          </div>
        </CardBody>
      </Card>
      {valid && <RateCompare kind="deposit" amount={amount.value} months={months.value} capitalize={capitalize} />}
    </div>
  );
}
