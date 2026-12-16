"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { fill } from "@/i18n/fill";
import { bestBuy, bestSell, listBanks, matchesQuery } from "@/lib/rates/derive";
import { sortBy, type SortDirection } from "@/lib/rates/sort";
import { BANK_CURRENCIES, type BankCurrency, type BankSummary } from "@/lib/rates/types";
import { Input } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SortHeader, Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useMarket } from "./market-provider";
import { RateCell } from "./bank-rates-table";
import { BankLink } from "./bank-link";

type Side = "buy" | "sell";
type SortKey = "name" | `${BankCurrency}-${Side}`;

// Barcha banklar × USD/EUR/RUB (olish/sotish). Har ustunda eng foydali narx belgilanadi.
export function BanksMatrix() {
  const { dict, lang } = useI18n();
  const { data } = useMarket();
  const searchId = useId();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; direction: SortDirection }>({ key: "USD-sell", direction: "asc" });

  const banks = useMemo(() => listBanks(data), [data]);
  const best = useMemo(
    () =>
      Object.fromEntries(
        BANK_CURRENCIES.map((code) => [code, { buy: bestBuy(data.data[code])?.buy ?? 0, sell: bestSell(data.data[code])?.sell ?? 0 }]),
      ) as Record<BankCurrency, { buy: number; sell: number }>,
    [data],
  );

  const pick = (bank: BankSummary) => {
    if (sort.key === "name") return bank.name;
    const [code, side] = sort.key.split("-") as [BankCurrency, Side];
    return bank.rates[code]?.[side] ?? null;
  };
  const filtered = banks.filter((bank) => matchesQuery(bank.name, query));
  const rows = sortBy(filtered, pick, sort.direction);
  const toggle = (key: SortKey) =>
    setSort((current) => ({
      key,
      direction: current.key === key ? (current.direction === "asc" ? "desc" : "asc") : key.endsWith("-buy") ? "desc" : "asc",
    }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 px-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex w-full max-w-md flex-col gap-1.5">
          <label htmlFor={searchId} className="text-sm font-semibold text-text">
            {dict.banksPage.searchLabel}
          </label>
          <Input
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={dict.banksPage.searchPlaceholder}
            autoComplete="off"
          />
        </div>
        <p className="num text-sm text-muted" aria-live="polite">
          {fill(dict.banksPage.count, { shown: rows.length, total: banks.length })}
        </p>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title={dict.banksPage.noResults}
          action={
            <Button variant="outline" size="sm" onClick={() => setQuery("")}>
              {dict.banksPage.resetSearch}
            </Button>
          }
        />
      ) : (
        <TableWrap className="relative">
          <Table className="min-w-[760px]">
            <caption className="sr-only">{dict.banksPage.tableCaption}</caption>
            <THead>
              <TR className="hover:bg-transparent">
                <TH
                  rowSpan={2}
                  aria-sort={sort.key === "name" ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
                  className="sticky left-0 z-10 bg-surface-2 align-bottom"
                >
                  <button type="button" onClick={() => toggle("name")} className="inline-flex items-center gap-1 uppercase hover:text-text">
                    {dict.common.bank}
                    <span aria-hidden="true" className={sort.key === "name" ? "text-[10px]" : "text-[10px] opacity-30"}>
                      {sort.key === "name" && sort.direction === "asc" ? "▲" : "▼"}
                    </span>
                  </button>
                </TH>
                {BANK_CURRENCIES.map((code) => (
                  <TH key={code} colSpan={2} className="border-l border-line text-center">
                    <Link href={`/${lang}/valyuta/${code.toLowerCase()}/`} className="hover:text-text hover:underline">
                      {code}
                    </Link>
                  </TH>
                ))}
              </TR>
              <TR className="hover:bg-transparent">
                {BANK_CURRENCIES.flatMap((code) =>
                  (["buy", "sell"] as const).map((side) => {
                    const key = `${code}-${side}` as SortKey;
                    return (
                      <SortHeader
                        key={key}
                        className={side === "buy" ? "border-l border-line text-right" : "text-right"}
                        active={sort.key === key}
                        direction={sort.direction}
                        onClick={() => toggle(key)}
                      >
                        <span className="sr-only">{code} </span>
                        {dict.rates[side]}
                      </SortHeader>
                    );
                  }),
                )}
              </TR>
            </THead>
            <TBody>
              {rows.map((bank) => (
                <TR key={bank.slug}>
                  <TD className="sticky left-0 z-10 bg-surface font-medium whitespace-nowrap">
                    <BankLink name={bank.name} className="text-text hover:text-primary hover:underline" />
                  </TD>
                  {BANK_CURRENCIES.flatMap((code) => {
                    const rate = bank.rates[code];
                    return [
                      <RateCell
                        key={`${code}-buy`}
                        className="border-l border-line"
                        value={rate?.buy ?? 0}
                        best={!!rate?.buy && rate.buy === best[code].buy}
                        bestLabel={dict.rates.bestValue}
                      />,
                      <RateCell
                        key={`${code}-sell`}
                        value={rate?.sell ?? 0}
                        best={!!rate?.sell && rate.sell === best[code].sell}
                        bestLabel={dict.rates.bestValue}
                      />,
                    ];
                  })}
                </TR>
              ))}
            </TBody>
          </Table>
        </TableWrap>
      )}
      <p className="flex items-center gap-2 px-5 text-sm text-muted">
        <span aria-hidden="true" className="inline-flex h-5 items-center rounded bg-success-soft px-1.5 text-xs font-bold text-success">
          ★
        </span>
        {dict.banksPage.legend}
      </p>
    </div>
  );
}
