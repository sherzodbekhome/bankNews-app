"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/i18n-provider";
import { fill } from "@/i18n/fill";
import { CURRENCIES } from "@/lib/config";
import { formatRate } from "@/lib/format";
import { useFavorites } from "@/lib/rates/favorites";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { useMarket } from "./market-provider";
import { CurrencyBadge } from "./currency-badge";
import { ChangeIndicator } from "./change-indicator";

// Barcha 9 valyutaning MB kursi. Sevimlilar (☆) birinchi turadi — tartib foydalanuvchining o'zi uchun.
export function CurrencyTable() {
  const { dict, lang } = useI18n();
  const { cbu, cbuStatus } = useMarket();
  const { favorites, toggle } = useFavorites();
  const ordered = [...CURRENCIES].sort((a, b) => Number(favorites.includes(b)) - Number(favorites.includes(a)));

  return (
    <TableWrap className="relative">
      <Table>
        <THead>
          <TR className="hover:bg-transparent">
            <TH className="w-10">
              <span className="sr-only">{dict.rates.favorites}</span>
            </TH>
            <TH>{dict.common.currency}</TH>
            <TH className="text-right">{dict.rates.cbuRate}</TH>
            <TH className="text-right">{dict.rates.change}</TH>
          </TR>
        </THead>
        <TBody>
          {ordered.map((code) => {
            const rate = cbu[code];
            const favorite = favorites.includes(code);
            return (
              <TR key={code}>
                <TD className="py-2 pr-0">
                  <button
                    type="button"
                    onClick={() => toggle(code)}
                    aria-pressed={favorite}
                    aria-label={fill(favorite ? dict.rates.removeFavorite : dict.rates.addFavorite, { code })}
                    className={cn(
                      "inline-flex size-8 items-center justify-center rounded-lg text-lg transition hover:bg-surface-2",
                      favorite ? "text-accent" : "text-muted",
                    )}
                  >
                    <span aria-hidden="true">{favorite ? "★" : "☆"}</span>
                  </button>
                </TD>
                <TD>
                  <Link href={`/${lang}/valyuta/${code.toLowerCase()}/`} className="flex items-center gap-3 hover:underline">
                    <CurrencyBadge code={code} size="sm" />
                    <span className="min-w-0">
                      <span className="block font-semibold text-text">{code}</span>
                      <span className="block text-xs text-muted">{dict.currencies[code]}</span>
                    </span>
                  </Link>
                </TD>
                <TD className="num text-right font-semibold whitespace-nowrap text-text">
                  {rate ? formatRate(rate.rate) : cbuStatus === "loading" ? <Skeleton className="ml-auto h-5 w-20" /> : "—"}
                </TD>
                <TD className="text-right">
                  {rate ? <ChangeIndicator diff={rate.diff} pct={rate.diffPct} showPct={false} /> : <span className="text-muted">—</span>}
                </TD>
              </TR>
            );
          })}
        </TBody>
      </Table>
    </TableWrap>
  );
}
