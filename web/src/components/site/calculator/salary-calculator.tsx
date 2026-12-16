"use client";

import { useState } from "react";
import { useDict } from "@/i18n/i18n-provider";
import { fill } from "@/i18n/fill";
import { salaryGrossFromNet, salaryNet, TAX_CONFIG } from "@/lib/calc/salary";
import { formatNumber } from "@/lib/format";
import { formatStamp } from "@/lib/rates/dates";
import { Card, CardBody } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Segmented } from "@/components/ui/segmented";
import { money, NumberField, readNumber, ResultTile } from "./calc-ui";

type Mode = "gross" | "net";

export function SalaryCalculator() {
  const dict = useDict();
  const t = dict.calc;
  const s = t.salary;
  const sum = dict.common.sum;
  const [mode, setMode] = useState<Mode>("gross");
  const [raw, setRaw] = useState("5 000 000");

  const input = readNumber(raw, (value) => value > 0);
  // Nettodan hisoblanganda ham bir xil formula: avval bruttoni topamiz, keyin to'liq taqsimot
  const gross = input.ok ? (mode === "gross" ? input.value : salaryGrossFromNet(input.value)) : null;
  const result = gross ? salaryNet(gross) : null;

  return (
    <Card>
      <CardBody className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <p className="text-sm font-semibold text-text">{s.mode}</p>
            <Segmented<Mode>
              label={s.mode}
              value={mode}
              onChange={setMode}
              options={[
                { value: "gross", label: s.grossToNet },
                { value: "net", label: s.netToGross },
              ]}
            />
          </div>
          <NumberField label={mode === "gross" ? s.gross : s.netInput} value={raw} onChange={setRaw} error={input.ok ? undefined : t.invalid} />
          <p className="text-xs leading-relaxed text-muted">
            {fill(s.note, { year: TAX_CONFIG.asOf, min: formatNumber(TAX_CONFIG.minWage), date: formatStamp(TAX_CONFIG.minWageAsOf) })}
          </p>
        </div>
        <div className="flex flex-col gap-4" aria-live="polite">
          <h3 className="sr-only">{t.resultTitle}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {mode === "gross" ? (
              <ResultTile label={s.net} value={money(result?.net, sum)} emphasis />
            ) : (
              <ResultTile label={s.grossResult} value={money(result?.gross, sum)} emphasis />
            )}
            <ResultTile label={s.tax} value={money(result?.incomeTax, sum)} />
            <ResultTile label={s.inps} value={money(result?.inpsPart, sum)} />
            <ResultTile label={s.budget} value={money(result?.budgetPart, sum)} />
            <ResultTile label={s.perDay} value={money(result?.perDay, sum)} />
            <ResultTile label={s.yearly} value={money(result?.yearly, sum)} />
          </div>
          {result?.belowMinWage && <Notice tone="warning">{fill(s.belowMin, { min: formatNumber(TAX_CONFIG.minWage) })}</Notice>}
        </div>
      </CardBody>
    </Card>
  );
}
