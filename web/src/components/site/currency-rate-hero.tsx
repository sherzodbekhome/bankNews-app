"use client";

import { useI18n } from "@/i18n/i18n-provider";
import type { CurrencyCode } from "@/lib/config";
import { formatRate } from "@/lib/format";
import { bestBuy, bestSell } from "@/lib/rates/derive";
import { formatStamp } from "@/lib/rates/dates";
import { isBankCurrency, type BankRate } from "@/lib/rates/types";
import { Skeleton } from "@/components/ui/skeleton";
import { useMarket } from "./market-provider";
import { ChangeIndicator } from "./change-indicator";
import { BankLink } from "./bank-link";

function BankTile({ label, rate, value }: { label: string; rate: BankRate | null; value: number | undefined }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-bg px-4 py-3">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="num mt-1 text-xl font-bold text-success">{value ? formatRate(value) : "—"}</p>
      {rate && (
        <BankLink name={rate.name} className="block truncate text-sm text-text hover:underline" />
      )}
    </div>
  );
}

// Valyuta sahifasi boshidagi asosiy raqamlar: MB kursi (o'zgarish bilan) va banklardagi eng foydali narxlar
export function CurrencyRateHero({ code }: { code: CurrencyCode }) {
  const { dict } = useI18n();
  const { cbu, data, cbuStatus } = useMarket();
  const rate = cbu[code];
  const rates = isBankCurrency(code) ? data.data[code] : undefined;
  const buyer = bestBuy(rates);
  const seller = bestSell(rates);
  return (
    <div className={isBankCurrency(code) ? "grid gap-3 sm:grid-cols-3 lg:w-[40rem]" : "grid gap-3 sm:w-72"}>
      <div className="rounded-xl border border-primary/30 bg-primary-soft px-4 py-3">
        <p className="text-xs font-medium text-primary">{dict.rates.cbuFull}</p>
        {rate ? (
          <>
            <p className="num mt-1 text-2xl font-bold text-text">{formatRate(rate.rate)}</p>
            <p className="text-sm">
              <ChangeIndicator diff={rate.diff} pct={rate.diffPct} showPct={false} />
              {rate.date && <span className="num ml-1 text-xs text-muted">· {formatStamp(rate.date)}</span>}
            </p>
          </>
        ) : cbuStatus === "loading" ? (
          <Skeleton className="mt-2 h-8 w-32" />
        ) : (
          <p className="mt-1 text-sm text-muted">{dict.rates.cbuUnavailable}</p>
        )}
      </div>
      {isBankCurrency(code) && (
        <>
          <BankTile label={dict.rates.bestBuy} rate={buyer} value={buyer?.buy} />
          <BankTile label={dict.rates.bestSell} rate={seller} value={seller?.sell} />
        </>
      )}
    </div>
  );
}
