"use client";

import { useI18n } from "@/i18n/i18n-provider";
import { bestBuy, bestSell } from "@/lib/rates/derive";
import { BANK_CURRENCIES, type BankRate } from "@/lib/rates/types";
import { formatRate } from "@/lib/format";
import { useMarket } from "./market-provider";
import { CurrencyBadge } from "./currency-badge";
import { BankLink } from "./bank-link";

function BestCell({ label, hint, rate, value }: { label: string; hint: string; rate: BankRate | null; value: number | undefined }) {
  return (
    <div className="min-w-0 rounded-xl bg-surface-2 px-3 py-2.5">
      <p className="text-xs font-medium text-muted" title={hint}>
        {label}
      </p>
      {rate && value ? (
        <>
          <p className="num text-lg font-bold text-success">{formatRate(value)}</p>
          <BankLink name={rate.name} className="block truncate text-sm font-medium text-text hover:underline" />
        </>
      ) : (
        <p className="text-lg font-bold text-muted">—</p>
      )}
    </div>
  );
}

// Har valyuta uchun: valyutani qayerda qimmatroq sotish (bank eng qimmat oladi) va arzonroq olish (bank eng arzon sotadi)
export function BestRates() {
  const { dict } = useI18n();
  const { data } = useMarket();
  return (
    <ul className="flex flex-col gap-3">
      {BANK_CURRENCIES.map((code) => {
        const rates = data.data[code];
        const buyer = bestBuy(rates);
        const seller = bestSell(rates);
        return (
          <li key={code} className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[7rem_1fr_1fr]">
            <div className="flex items-center gap-2.5">
              <CurrencyBadge code={code} size="sm" />
              <span className="font-bold text-text">{code}</span>
            </div>
            <BestCell label={`${dict.home.toSell} · ${dict.rates.bestBuy}`} hint={dict.rates.buyHint} rate={buyer} value={buyer?.buy} />
            <BestCell label={`${dict.home.toBuy} · ${dict.rates.bestSell}`} hint={dict.rates.sellHint} rate={seller} value={seller?.sell} />
          </li>
        );
      })}
    </ul>
  );
}
