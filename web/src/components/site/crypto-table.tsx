"use client";

import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/lib/format";
import { coinPriceDigits, loadCrypto, peekCrypto, type CryptoCoin, type CryptoResult } from "@/lib/rates/crypto";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { ChangeIndicator } from "./change-indicator";
import { UpdatedStamp } from "./updated-stamp";
import { useMarket } from "./market-provider";

type Status = "loading" | "ready" | "failed";

function useCompact() {
  const { dict } = useI18n();
  const t = dict.cryptoPage;
  return (value: number) => {
    if (!value) return "—";
    if (value >= 1e9) return `${formatNumber(value / 1e9, 2)} ${t.billion}`;
    if (value >= 1e6) return `${formatNumber(value / 1e6, 2)} ${t.million}`;
    return formatNumber(value);
  };
}

function CoinIcon({ coin }: { coin: CryptoCoin }) {
  if (!coin.image) {
    return (
      <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-[10px] font-bold text-muted">
        {coin.symbol.slice(0, 3)}
      </span>
    );
  }
  // Statik eksportda next/image optimizatsiyasi yo'q — oddiy img, lazy yuklanadi
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={coin.image} alt="" width={28} height={28} loading="lazy" className="size-7 shrink-0 rounded-full" />;
}

function CryptoRows({ coins, usdRate }: { coins: CryptoCoin[]; usdRate: number | null }) {
  const { dict } = useI18n();
  const t = dict.cryptoPage;
  const compact = useCompact();
  return (
    <TableWrap className="relative">
      <Table>
        <caption className="sr-only">{t.tableCaption}</caption>
        <THead>
          <TR className="hover:bg-transparent">
            <TH className="hidden w-12 sm:table-cell">{t.rank}</TH>
            <TH>{t.coin}</TH>
            <TH className="text-right">{t.priceUsd}</TH>
            <TH className="hidden text-right md:table-cell">{t.priceUzs}</TH>
            <TH className="hidden text-right sm:table-cell">{t.change24h}</TH>
            <TH className="hidden text-right lg:table-cell">{t.marketCap}</TH>
            <TH className="hidden text-right lg:table-cell">{t.volume}</TH>
          </TR>
        </THead>
        <TBody>
          {coins.map((coin) => (
            <TR key={coin.symbol}>
              <TD className="num hidden text-muted sm:table-cell">{coin.rank < 9999 ? coin.rank : "—"}</TD>
              <TD>
                <div className="flex items-center gap-2.5">
                  <CoinIcon coin={coin} />
                  <div className="min-w-0">
                    <p className="max-w-36 truncate font-semibold text-text sm:max-w-none">{coin.name}</p>
                    <p className="flex items-center gap-2 text-xs text-muted">
                      {coin.symbol}
                      {/* Telefonda 24 soatlik o'zgarish shu yerda — alohida ustun ekranga sig'maydi */}
                      <ChangeIndicator diff={coin.change} showPct={false} unit="%" className="sm:hidden" />
                    </p>
                  </div>
                </div>
              </TD>
              <TD className="num text-right font-semibold whitespace-nowrap text-text">
                ${formatNumber(coin.usd, coinPriceDigits(coin.usd))}
                {usdRate && (
                  <span className="block text-xs font-normal text-muted md:hidden">
                    {formatNumber(coin.usd * usdRate, coin.usd * usdRate >= 100 ? 0 : 2)} {dict.common.sum}
                  </span>
                )}
              </TD>
              <TD className="num hidden text-right whitespace-nowrap md:table-cell">
                {usdRate ? `${formatNumber(coin.usd * usdRate, coin.usd * usdRate >= 100 ? 0 : 2)} ${dict.common.sum}` : "—"}
              </TD>
              <TD className="hidden text-right sm:table-cell">
                <ChangeIndicator diff={coin.change} showPct={false} unit="%" />
              </TD>
              <TD className="num hidden text-right whitespace-nowrap lg:table-cell">{compact(coin.marketCap)}</TD>
              <TD className="num hidden text-right whitespace-nowrap lg:table-cell">{compact(coin.volume)}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </TableWrap>
  );
}

// Top kriptovalyutalar: CoinGecko → BankNews server → Binance (birinchisi ishlamasa keyingisi)
export function CryptoTable() {
  const { dict } = useI18n();
  const t = dict.cryptoPage;
  const { cbu } = useMarket();
  const [result, setResult] = useState<CryptoResult | null>(peekCrypto);
  const [status, setStatus] = useState<Status>(() => (peekCrypto() ? "ready" : "loading"));
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");

  const load = useCallback(async (force: boolean) => {
    setBusy(true);
    const value = await loadCrypto(force);
    setResult(value);
    setStatus(value ? "ready" : "failed");
    setBusy(false);
  }, []);

  useEffect(() => {
    let alive = true;
    loadCrypto().then((value) => {
      if (!alive) return;
      setResult(value);
      setStatus(value ? "ready" : "failed");
    });
    return () => {
      alive = false;
    };
  }, []);

  const usdRate = cbu.USD?.rate ?? null;
  const needle = query.trim().toLowerCase();
  const coins = (result?.coins ?? []).filter(
    (coin) => !needle || coin.symbol.toLowerCase().includes(needle) || coin.name.toLowerCase().includes(needle),
  );

  if (status === "loading") {
    return (
      <div className="flex flex-col gap-3 p-5" aria-busy="true">
        <span className="sr-only">{dict.common.loading}</span>
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} className="h-10" />
        ))}
      </div>
    );
  }

  if (status === "failed" || !result) {
    return (
      <div className="p-5">
        <Notice
          tone="danger"
          action={
            <Button size="sm" variant="outline" onClick={() => load(true)} loading={busy}>
              {dict.common.retry}
            </Button>
          }
        >
          {t.failed}
        </Notice>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 px-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full sm:w-80">
          <label htmlFor="crypto-search" className="text-sm font-semibold text-text">
            {t.searchLabel}
          </label>
          <Input
            id="crypto-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t.searchPlaceholder}
            autoComplete="off"
            className="mt-1.5"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <UpdatedStamp iso={new Date(result.fetchedAt).toISOString()} />
          <Button size="sm" variant="outline" onClick={() => load(true)} loading={busy}>
            {t.refresh}
          </Button>
        </div>
      </div>
      {coins.length ? (
        <CryptoRows coins={coins} usdRate={usdRate} />
      ) : (
        <EmptyState
          title={t.empty}
          action={
            <Button size="sm" variant="outline" onClick={() => setQuery("")}>
              {dict.common.cancel}
            </Button>
          }
        />
      )}
      <div className="flex flex-col gap-1 px-5 text-xs text-muted">
        <p>{fill(t.source, { source: result.source === "BankNews" ? "BankNews (CoinGecko)" : result.source })}</p>
        {usdRate && <p>{fill(t.uzsNote, { rate: formatNumber(usdRate, 2) })}</p>}
      </div>
    </div>
  );
}
