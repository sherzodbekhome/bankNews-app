"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { formatNumber, formatRate } from "@/lib/format";
import { bestBuy, bestSell } from "@/lib/rates/derive";
import { sortBy, type SortDirection } from "@/lib/rates/sort";
import type { BankCurrency, BankRate } from "@/lib/rates/types";
import { SortHeader, Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { useMarket } from "./market-provider";
import { BankLink } from "./bank-link";

type SortKey = "name" | "buy" | "sell" | "spread";

// Eng foydali narx katagi: rang + ★ + ekran o'quvchi uchun so'z (rang yolg'iz ma'no tashimaydi)
export function RateCell({ value, best, bestLabel, className }: { value: number; best: boolean; bestLabel: string; className?: string }) {
  return (
    <TD className={cn("num text-right whitespace-nowrap", best ? "bg-success-soft font-bold text-success" : "text-text", className)}>
      {value > 0 ? formatRate(value) : "—"}
      {best && (
        <>
          <span aria-hidden="true"> ★</span>
          <span className="sr-only"> — {bestLabel}</span>
        </>
      )}
    </TD>
  );
}

export function BankRatesTable({ code }: { code: BankCurrency }) {
  const { dict } = useI18n();
  const { data } = useMarket();
  const rates = data.data[code] ?? [];
  const [sort, setSort] = useState<{ key: SortKey; direction: SortDirection }>({ key: "sell", direction: "asc" });
  const buyer = bestBuy(rates);
  const seller = bestSell(rates);

  const pick = (row: BankRate) => (sort.key === "name" ? row.name : sort.key === "spread" ? (row.buy && row.sell ? row.spread : null) : row[sort.key]);
  const rows = sortBy(rates, pick, sort.direction);
  const toggle = (key: SortKey) =>
    setSort((current) => ({
      key,
      // Birinchi bosishda foydali yo'nalish: olish — kamayish, sotish/spread — o'sish
      direction: current.key === key ? (current.direction === "asc" ? "desc" : "asc") : key === "buy" ? "desc" : "asc",
    }));

  return (
    <TableWrap className="relative">
      <Table>
        <caption className="sr-only">{dict.currencyPage.banksTitle.replace("{code}", code)}</caption>
        <THead>
          <TR className="hover:bg-transparent">
            <TH className="w-10 text-right">#</TH>
            <SortHeader active={sort.key === "name"} direction={sort.direction} onClick={() => toggle("name")}>
              {dict.common.bank}
            </SortHeader>
            <SortHeader className="text-right" active={sort.key === "buy"} direction={sort.direction} onClick={() => toggle("buy")}>
              {dict.rates.buy}
            </SortHeader>
            <SortHeader className="text-right" active={sort.key === "sell"} direction={sort.direction} onClick={() => toggle("sell")}>
              {dict.rates.sell}
            </SortHeader>
            <SortHeader className="text-right" active={sort.key === "spread"} direction={sort.direction} onClick={() => toggle("spread")}>
              {dict.rates.spread}
            </SortHeader>
          </TR>
        </THead>
        <TBody>
          {rows.map((row, index) => (
            <TR key={row.name}>
              <TD className="num text-right text-muted">{index + 1}</TD>
              <TD className="font-medium">
                <BankLink name={row.name} className="text-text hover:text-primary hover:underline" />
              </TD>
              <RateCell value={row.buy} best={!!buyer && row.buy === buyer.buy} bestLabel={dict.rates.bestValue} />
              <RateCell value={row.sell} best={!!seller && row.sell === seller.sell} bestLabel={dict.rates.bestValue} />
              <TD className="num text-right text-muted">{row.buy && row.sell ? formatNumber(row.spread) : "—"}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </TableWrap>
  );
}
