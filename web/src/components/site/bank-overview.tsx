"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { fill } from "@/i18n/fill";
import { formatNumber, formatRate, formatSigned } from "@/lib/format";
import { findBank } from "@/lib/rates/derive";
import { BANK_CURRENCIES, type BankCurrency, type BankRate, type BankSummary } from "@/lib/rates/types";
import { Badge } from "@/components/ui/badge";
import { useMarket } from "./market-provider";
import { CurrencyBadge } from "./currency-badge";

// O'rin: teng narxli banklar bir xil o'rinni bo'lishadi ("2-o'rin" ikki bankda bo'lishi mumkin)
function rankOf(value: number, all: number[], higherIsBetter: boolean): { place: number; total: number } {
  const valid = all.filter((item) => item > 0);
  const better = valid.filter((item) => (higherIsBetter ? item > value : item < value)).length;
  return { place: better + 1, total: valid.length };
}

function Row({ label, value, extra }: { label: string; value: string; extra?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="num text-right font-semibold text-text">
        {value} {extra}
      </dd>
    </div>
  );
}

function CurrencyCard({ code, rate, all }: { code: BankCurrency; rate: BankRate | undefined; all: BankRate[] }) {
  const { dict, lang } = useI18n();
  const { cbu } = useMarket();
  const cbuRate = cbu[code]?.rate;
  if (!rate) {
    return (
      <li className="rounded-2xl border border-dashed border-line bg-surface p-5">
        <div className="flex items-center gap-3">
          <CurrencyBadge code={code} size="sm" />
          <span className="font-bold text-text">{code}</span>
        </div>
        <p className="mt-3 text-sm text-muted">{dict.rates.notQuoted}</p>
      </li>
    );
  }
  const buyRank = rate.buy ? rankOf(rate.buy, all.map((item) => item.buy), true) : null;
  const sellRank = rate.sell ? rankOf(rate.sell, all.map((item) => item.sell), false) : null;
  return (
    <li className="rounded-2xl border border-line bg-surface p-5 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <Link href={`/${lang}/valyuta/${code.toLowerCase()}/`} className="flex items-center gap-3 hover:underline">
          <CurrencyBadge code={code} size="sm" />
          <span>
            <span className="block font-bold text-text">{code}</span>
            <span className="block text-xs text-muted">{dict.currencies[code]}</span>
          </span>
        </Link>
        {(buyRank?.place === 1 || sellRank?.place === 1) && <Badge tone="success">★ {dict.bankPage.bestBadge}</Badge>}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-surface-2 px-3 py-2.5">
          <p className="text-xs text-muted" title={dict.rates.buyHint}>
            {dict.rates.buy}
          </p>
          <p className={buyRank?.place === 1 ? "num text-xl font-bold text-success" : "num text-xl font-bold text-text"}>{formatRate(rate.buy || null)}</p>
        </div>
        <div className="rounded-xl bg-surface-2 px-3 py-2.5">
          <p className="text-xs text-muted" title={dict.rates.sellHint}>
            {dict.rates.sell}
          </p>
          <p className={sellRank?.place === 1 ? "num text-xl font-bold text-success" : "num text-xl font-bold text-text"}>{formatRate(rate.sell || null)}</p>
        </div>
      </div>
      <dl className="mt-3 divide-y divide-line">
        <Row label={dict.rates.spread} value={rate.buy && rate.sell ? formatNumber(rate.spread) : "—"} />
        {cbuRate && (
          <Row
            label={`${dict.bankPage.vsCbu} (${dict.rates.buy} / ${dict.rates.sell})`}
            value={`${rate.buy ? formatSigned(rate.buy - cbuRate) : "—"} / ${rate.sell ? formatSigned(rate.sell - cbuRate) : "—"}`}
          />
        )}
      </dl>
      <ul className="mt-2 flex flex-col gap-1 text-xs text-muted">
        {buyRank && <li className="num">{fill(dict.bankPage.rankBuy, { place: buyRank.place, total: buyRank.total })}</li>}
        {sellRank && <li className="num">{fill(dict.bankPage.rankSell, { place: sellRank.place, total: sellRank.total })}</li>}
      </ul>
    </li>
  );
}

// Bank kurslari: brauzerda yangi ma'lumot kelsa yangilanadi; bank yangi faylda bo'lmasa build qiymati qoladi
export function BankOverview({ slug, initial }: { slug: string; initial: BankSummary }) {
  const { data } = useMarket();
  const bank = findBank(data, slug) ?? initial;
  return (
    <ul className="grid gap-4 md:grid-cols-3">
      {BANK_CURRENCIES.map((code) => (
        <CurrencyCard key={code} code={code} rate={bank.rates[code]} all={data.data[code] ?? []} />
      ))}
    </ul>
  );
}
