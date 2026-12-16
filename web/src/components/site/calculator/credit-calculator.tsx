"use client";

import { useState } from "react";
import { useDict } from "@/i18n/i18n-provider";
import { loanAnnuity, loanDifferential, MAX_ANNUAL_RATE, validTerm } from "@/lib/calc/loan";
import { formatNumber } from "@/lib/format";
import { Card, CardBody } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { money, NumberField, readNumber, ResultTile, SplitBar } from "./calc-ui";
import { RateCompare } from "./rate-compare";

type LoanType = "annuity" | "differential";

export function CreditCalculator() {
  const dict = useDict();
  const t = dict.calc;
  const c = t.credit;
  const sum = dict.common.sum;
  const [amountRaw, setAmount] = useState("50 000 000");
  const [monthsRaw, setMonths] = useState("36");
  const [rateRaw, setRate] = useState("24");
  const [type, setType] = useState<LoanType>("annuity");

  const amount = readNumber(amountRaw, (value) => value > 0);
  const months = readNumber(monthsRaw, (value) => validTerm(value));
  const rate = readNumber(rateRaw, (value) => value >= 0 && value <= MAX_ANNUAL_RATE);
  const valid = amount.ok && months.ok && rate.ok;
  const input = { principal: amount.value, months: months.value, annualRate: rate.value };
  const result = valid ? (type === "annuity" ? loanAnnuity(input) : loanDifferential(input)) : null;

  return (
    <div className="flex flex-col gap-6">
      <Card>
        {/* minmax(0,1fr): telefonda ustun eng uzun so'z ("Дифференцированный") kengligiga cho'zilib, maydonlar kartadan chiqib ketmasin */}
        <CardBody className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="flex flex-col gap-4">
            <NumberField label={c.amount} value={amountRaw} onChange={setAmount} error={amount.ok ? undefined : t.invalid} />
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField label={t.termMonths} value={monthsRaw} onChange={setMonths} error={months.ok ? undefined : t.termHint} />
              <NumberField
                label={t.annualRate}
                value={rateRaw}
                onChange={setRate}
                error={rate.ok ? undefined : t.invalid}
                hint={rate.ok && rate.value === 0 ? c.zeroHint : undefined}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-semibold text-text">{c.type}</p>
              {/* 360 px da ruscha ikki variant bir qatorga sig'maydi — tanlagich o'z ichida suriladi */}
              <div className="overflow-x-auto">
                <Segmented<LoanType>
                  label={c.type}
                  value={type}
                  onChange={setType}
                  options={[
                    { value: "annuity", label: c.annuity },
                    { value: "differential", label: c.differential },
                  ]}
                />
              </div>
              <p className="text-xs text-muted">{type === "annuity" ? c.annuityHint : c.differentialHint}</p>
            </div>
          </div>

          <div className="flex flex-col gap-4" aria-live="polite">
            <h3 className="sr-only">{t.resultTitle}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {type === "annuity" ? (
                <ResultTile label={c.monthly} value={money(result?.monthly, sum)} emphasis />
              ) : (
                <ResultTile label={`${c.first} → ${c.last}`} value={result ? `${formatNumber(result.first)} → ${formatNumber(result.last)}` : "—"} emphasis />
              )}
              <ResultTile label={c.total} value={money(result?.total, sum)} />
              <ResultTile label={c.overpay} value={money(result?.interest, sum)} />
              <ResultTile label={c.principal} value={money(valid ? amount.value : null, sum)} />
            </div>
            {result && (
              <SplitBar
                label={c.total}
                parts={[
                  { label: c.principal, value: amount.value, tone: "a" },
                  { label: c.interest, value: result.interest, tone: "b" },
                ]}
              />
            )}
          </div>
        </CardBody>
        {result && (
          <details className="border-t border-line">
            <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-text hover:bg-surface-2">{c.schedule}</summary>
            <TableWrap className="relative max-h-96 overflow-y-auto border-t border-line">
              <Table>
                <THead>
                  <TR className="hover:bg-transparent">
                    <TH className="text-right">{c.month}</TH>
                    <TH className="text-right">{c.payment}</TH>
                    <TH className="text-right">{c.principal}</TH>
                    <TH className="text-right">{c.interest}</TH>
                    <TH className="text-right">{c.balance}</TH>
                  </TR>
                </THead>
                <TBody>
                  {result.schedule.map((row) => (
                    <TR key={row.month}>
                      <TD className="num text-right text-muted">{row.month}</TD>
                      <TD className="num text-right font-semibold">{formatNumber(row.payment)}</TD>
                      <TD className="num text-right">{formatNumber(row.principal)}</TD>
                      <TD className="num text-right">{formatNumber(row.interest)}</TD>
                      <TD className="num text-right">{formatNumber(row.balance)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
          </details>
        )}
      </Card>
      {valid && <RateCompare kind="credit" amount={amount.value} months={months.value} />}
    </div>
  );
}
