"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/i18n-provider";
import { formatRate } from "@/lib/format";
import { historySeries } from "@/lib/rates/derive";
import { BANK_CURRENCIES } from "@/lib/rates/types";
import { Skeleton } from "@/components/ui/skeleton";
import { useMarket } from "./market-provider";
import { CurrencyBadge } from "./currency-badge";
import { ChangeIndicator } from "./change-indicator";
import { Sparkline } from "./sparkline";

// Bosh sahifadagi uchta katta karta: USD, EUR, RUB — MB kursi, kechagiga nisbatan o'zgarish, 30 kunlik chiziq
export function CbuCards() {
  const { dict, lang } = useI18n();
  const { cbu, data } = useMarket();
  return (
    <ul className="grid gap-4 md:grid-cols-3">
      {BANK_CURRENCIES.map((code) => {
        const rate = cbu[code];
        const series = historySeries(data.history, code).map((point) => point.value);
        return (
          <li key={code}>
            {/* aria-label qo'yilmaydi: u havola ichidagi kurs va o'zgarishni ekran o'quvchidan yashirardi */}
            <Link
              href={`/${lang}/valyuta/${code.toLowerCase()}/`}
              className="group block h-full rounded-2xl border border-line bg-surface p-5 shadow-card transition hover:border-primary/40 hover:shadow-lg"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <CurrencyBadge code={code} />
                  <div>
                    <p className="text-base font-bold text-text">{code}</p>
                    <p className="text-sm text-muted">{dict.currencies[code]}</p>
                  </div>
                </div>
                <Sparkline values={series} />
              </div>
              <p className="mt-4 text-xs font-semibold tracking-wide text-muted uppercase">{dict.rates.cbuRate}</p>
              {rate ? (
                <p className="num mt-1 text-3xl font-bold tracking-tight text-text">
                  {formatRate(rate.rate)} <span className="text-base font-semibold text-muted">{dict.common.sum}</span>
                </p>
              ) : (
                <Skeleton className="mt-2 h-9 w-40" />
              )}
              <p className="mt-2 text-sm text-muted">
                <ChangeIndicator diff={rate?.diff} pct={rate?.diffPct} /> {dict.rates.vsYesterday}
              </p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
