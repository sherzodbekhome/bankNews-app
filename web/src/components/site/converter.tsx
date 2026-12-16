"use client";

import { useId, useMemo, useState } from "react";
import { useDict } from "@/i18n/i18n-provider";
import { fill } from "@/i18n/fill";
import { CURRENCIES } from "@/lib/config";
import { convert, parseAmount } from "@/lib/calc/convert";
import { bestBuy, bestSell, cbuRateOf } from "@/lib/rates/derive";
import { isBankCurrency, type BankRate } from "@/lib/rates/types";
import { formatNumber, formatRate } from "@/lib/format";
import { Input, Select } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { useMarket } from "./market-provider";

const CODES = ["UZS", ...CURRENCIES] as const;
type Code = (typeof CODES)[number];

// So'mda katta summalar kasrsiz, kichik qiymatlar va valyutalar 2 kasr bilan
function formatAmount(value: number | null, code: string): string {
  if (value === null) return "—";
  return formatNumber(value, code === "UZS" && Math.abs(value) >= 100 ? 0 : 2);
}

type BankLine = { label: string; value: string; bank: string };

// Valyuta ↔ so'm juftligida bankdagi real narx: MB kursi bilan bank kursi farqini ko'rsatadi
function bankLines(amount: number, from: Code, to: Code, rates: BankRate[] | undefined, t: ReturnType<typeof useDict>["converter"]): BankLine[] {
  if (!Number.isFinite(amount) || amount <= 0) return [];
  const foreign = from === "UZS" ? to : from;
  if (!(from === "UZS" || to === "UZS") || foreign === "UZS") return [];
  const buyer = bestBuy(rates);
  const seller = bestSell(rates);
  const lines: BankLine[] = [];
  if (from === "UZS") {
    if (seller) lines.push({ label: t.bankSellLine, value: `${formatAmount(amount / seller.sell, to)} ${to}`, bank: seller.name });
    if (buyer) lines.push({ label: t.bankBuyLine, value: `${formatAmount(amount / buyer.buy, to)} ${to}`, bank: buyer.name });
  } else {
    if (seller) lines.push({ label: t.bankSellLine, value: `${formatAmount(amount * seller.sell, "UZS")} UZS`, bank: seller.name });
    if (buyer) lines.push({ label: t.bankBuyLine, value: `${formatAmount(amount * buyer.buy, "UZS")} UZS`, bank: buyer.name });
  }
  return lines;
}

export function Converter({
  defaultFrom = "USD",
  defaultTo = "UZS",
  defaultAmount = "100",
  className,
}: {
  defaultFrom?: Code;
  defaultTo?: Code;
  defaultAmount?: string;
  className?: string;
}) {
  const dict = useDict();
  const t = dict.converter;
  const { cbu, data } = useMarket();
  const [raw, setRaw] = useState(defaultAmount);
  const [from, setFrom] = useState<Code>(defaultFrom);
  const [to, setTo] = useState<Code>(defaultTo);
  const resultId = useId();

  const amount = parseAmount(raw);
  const invalid = raw.trim() !== "" && (!Number.isFinite(amount) || amount < 0);
  const rateOf = useMemo(() => cbuRateOf(cbu), [cbu]);
  const result = Number.isFinite(amount) ? convert(amount, from, to, rateOf) : null;
  const unitRate = convert(1, from, to, rateOf);
  const foreign = from === "UZS" ? to : from;
  const lines = isBankCurrency(foreign) ? bankLines(amount, from, to, data.data[foreign], t) : [];

  const amountId = useId();
  const options = CODES.map((code) => (
    <option key={code} value={code}>
      {code}
    </option>
  ));

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={amountId} className="text-sm font-semibold text-text">
          {t.amount}
        </label>
        <div className="flex gap-2">
          <Input
            id={amountId}
            inputMode="decimal"
            autoComplete="off"
            value={raw}
            onChange={(event) => setRaw(event.target.value)}
            aria-invalid={invalid || undefined}
            aria-controls={resultId}
            className="num min-w-0 flex-1 text-lg font-semibold"
          />
          <div className="w-28 shrink-0">
            <Select aria-label={t.from} value={from} onChange={(event) => setFrom(event.target.value as Code)} className="font-semibold">
              {options}
            </Select>
          </div>
        </div>
        <p className={cn("text-xs", invalid ? "text-danger" : "text-muted")}>{invalid ? dict.calc.invalid : dict.currencies[from]}</p>
      </div>

      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => {
            setFrom(to);
            setTo(from);
          }}
          aria-label={t.swap}
          title={t.swap}
          className="inline-flex size-10 items-center justify-center rounded-full border border-line bg-surface text-muted transition hover:bg-surface-2 hover:text-text"
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M8 3v18M8 21l-4-4M16 21V3M16 3l4 4" />
          </svg>
        </button>
      </div>

      <div id={resultId} aria-live="polite" className="flex flex-col gap-1.5">
        <p className="text-sm font-semibold text-text">{t.result}</p>
        <div className="flex gap-2">
          <output className="num flex h-11 min-w-0 flex-1 items-center overflow-hidden rounded-xl bg-surface-2 px-3.5 text-lg font-bold text-ellipsis whitespace-nowrap text-text">
            {result === null ? "—" : formatAmount(result, to)}
          </output>
          <div className="w-28 shrink-0">
            <Select aria-label={t.to} value={to} onChange={(event) => setTo(event.target.value as Code)} className="font-semibold">
              {options}
            </Select>
          </div>
        </div>
        <p className="text-xs text-muted">{dict.currencies[to]}</p>
      </div>

      <p className="num text-sm text-muted">
        {unitRate === null
          ? t.noRate
          : `${fill(t.rateLine, { from, to, rate: to === "UZS" ? formatRate(unitRate) : formatNumber(unitRate, unitRate < 1 ? 6 : 4) })} · ${t.cbuNote}`}
      </p>
      {lines.length > 0 && (
        <ul className="flex flex-col gap-2 rounded-xl bg-surface-2 p-3 text-sm">
          {lines.map((line) => (
            <li key={line.label}>
              <span className="text-muted">{fill(line.label, { value: "" }).replace(/:\s*$/, "")}: </span>
              <span className="num font-semibold whitespace-nowrap text-text">{line.value}</span>
              <span className="block text-xs text-muted">{fill(t.bankWho, { bank: line.bank })}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
