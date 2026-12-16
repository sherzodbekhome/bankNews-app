"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { fill } from "@/i18n/fill";
import { apiFetch } from "@/lib/api";
import { CURRENCIES } from "@/lib/config";
import { formatNumber } from "@/lib/format";
import { isCurrencyCode } from "@/lib/rates/derive";
import { loadCrypto, peekCrypto, type CryptoResult } from "@/lib/rates/crypto";
import { MAX_PORTFOLIO_ITEMS, sanitizePortfolio, type PortfolioItem } from "@/lib/rates/portfolio";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { NumberField, readNumber } from "../calculator/calc-ui";
import { ChangeIndicator } from "../change-indicator";
import { CurrencyBadge } from "../currency-badge";
import { useMarket } from "../market-provider";

const CRYPTO_ASSETS: [string, string][] = [
  ["BTC", "Bitcoin"],
  ["ETH", "Ethereum"],
  ["USDT", "Tether"],
  ["TON", "Toncoin"],
  ["SOL", "Solana"],
  ["BNB", "BNB"],
];
const CRYPTO_CODES = new Set(CRYPTO_ASSETS.map(([code]) => code));

// 1 birlik necha so'm: valyuta — MB kursi, oltin — 1 troy unsiya, kripto — USD narx × MB dollar kursi
function useUnitPrice(items: PortfolioItem[]) {
  const { data, cbu } = useMarket();
  const [crypto, setCrypto] = useState<CryptoResult | null>(peekCrypto);
  const needsCrypto = items.some((item) => CRYPTO_CODES.has(item.sym));
  useEffect(() => {
    if (!needsCrypto) return;
    let alive = true;
    loadCrypto().then((value) => alive && value && setCrypto(value));
    return () => {
      alive = false;
    };
  }, [needsCrypto]);

  const usd = cbu.USD?.rate ?? null;
  return (sym: string): number | null => {
    if (sym === "UZS") return 1;
    if (isCurrencyCode(sym)) return cbu[sym]?.rate ?? null;
    const metal = data.metals[sym as keyof typeof data.metals];
    if (metal && usd) return metal.usd * usd;
    const coin = crypto?.coins.find((item) => item.symbol === sym);
    return coin && usd ? coin.usd * usd : null;
  };
}

function AddAssetForm({ disabled, onAdd }: { disabled: boolean; onAdd: (item: PortfolioItem) => void }) {
  const { dict } = useI18n();
  const t = dict.cabinet;
  const [sym, setSym] = useState("USD");
  const [amount, setAmount] = useState("");
  const [price, setPrice] = useState("");
  const [touched, setTouched] = useState(false);
  const amt = readNumber(amount, (value) => value > 0 && value <= 1e12);
  const buy = readNumber(price, (value) => value >= 0 && value <= 1e12);
  const priceOk = !price.trim() || buy.ok;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!amt.ok || !priceOk || disabled) return;
    onAdd({ id: Date.now(), sym, amt: amt.value, buyPrice: price.trim() ? buy.value : 0 });
    setAmount("");
    setPrice("");
    setTouched(false);
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-start">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="asset-symbol" className="text-sm font-semibold text-text">
          {t.asset}
        </label>
        <Select id="asset-symbol" value={sym} onChange={(event) => setSym(event.target.value)}>
          <optgroup label={dict.common.currency}>
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </optgroup>
          <optgroup label={dict.nav.crypto}>
            {CRYPTO_ASSETS.map(([code, name]) => (
              <option key={code} value={code}>
                {code} — {name}
              </option>
            ))}
          </optgroup>
          <optgroup label={dict.nav.metals}>
            <option value="XAU">XAU — {dict.metalNames.XAU}</option>
          </optgroup>
        </Select>
      </div>
      <NumberField
        label={t.quantity}
        value={amount}
        onChange={setAmount}
        error={touched && !amt.ok ? dict.calc.invalid : undefined}
        hint={sym === "XAU" ? t.xauUnit : undefined}
      />
      <NumberField
        label={t.buyPrice}
        value={price}
        onChange={setPrice}
        error={touched && !priceOk ? dict.calc.invalid : undefined}
        hint={t.buyPriceHint}
      />
      <div className="flex flex-col gap-1.5">
        <span aria-hidden="true" className="hidden h-5 sm:block" />
        <Button type="submit" variant="outline" disabled={disabled}>
          {t.add}
        </Button>
      </div>
      {disabled && <p className="text-sm text-warning sm:col-span-4">{t.portfolioLimit}</p>}
    </form>
  );
}

export function PortfolioPanel() {
  const { dict } = useI18n();
  const t = dict.cabinet;
  const toast = useToast();
  const { cbu } = useMarket();
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [items, setItems] = useState<PortfolioItem[]>([]);
  // Serverdagi oxirgi saqlangan ro'yxat. "Saqlanmagan" belgisi shundan hisoblanadi: saqlash ketayotganda
  // yangi aktiv qo'shilsa, javob kelganda u ham saqlangan deb ko'rsatilmasligi uchun
  const [savedItems, setSavedItems] = useState<PortfolioItem[]>([]);
  const dirty = items !== savedItems;
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const unitPrice = useUnitPrice(items);

  useEffect(() => {
    let alive = true;
    apiFetch<{ portfolio?: unknown }>("/api/user/portfolio")
      .then((data) => {
        if (!alive) return;
        const loaded = sanitizePortfolio(data.portfolio);
        setItems(loaded);
        setSavedItems(loaded);
        setStatus("ready");
      })
      .catch(() => alive && setStatus("error"));
    return () => {
      alive = false;
    };
  }, [attempt]);

  const update = (next: PortfolioItem[]) => {
    setItems(next);
  };

  const save = async () => {
    setSaving(true);
    const snapshot = items;
    try {
      await apiFetch("/api/user/portfolio", { method: "POST", body: { portfolio: snapshot } });
      setSavedItems(snapshot);
      toast(t.portfolioSaved, "success");
    } catch {
      toast(t.loadFailed, "danger");
    } finally {
      setSaving(false);
    }
  };

  const rows = items.map((item) => {
    const price = unitPrice(item.sym);
    const value = price !== null ? price * item.amt : null;
    const cost = item.buyPrice > 0 ? item.buyPrice * item.amt : null;
    const diff = value !== null && cost ? value - cost : null;
    return { item, value, diff, pct: diff !== null && cost ? (diff / cost) * 100 : null };
  });
  const total = rows.reduce((sum, row) => sum + (row.value ?? 0), 0);
  const usd = cbu.USD?.rate;

  return (
    <Card>
      <CardHeader
        title={t.portfolioTitle}
        description={t.portfolioDesc}
        action={
          status === "ready" && (
            <Button size="sm" onClick={save} loading={saving} disabled={!dirty}>
              {t.portfolioSave}
            </Button>
          )
        }
      />
      <CardBody className="flex flex-col gap-5">
        {status === "loading" && (
          <div className="flex flex-col gap-2" aria-busy="true">
            <Skeleton className="h-16" />
            <Skeleton className="h-11" />
          </div>
        )}
        {status === "error" && (
          <Notice
            tone="danger"
            action={
              <Button size="sm" variant="outline" onClick={() => (setStatus("loading"), setAttempt((n) => n + 1))}>
                {dict.common.retry}
              </Button>
            }
          >
            {t.loadFailed}
          </Notice>
        )}
        {status === "ready" && (
          <>
            {items.length > 0 && (
              <div className="rounded-xl bg-surface-2 px-4 py-3">
                <p className="text-xs font-medium text-muted">{t.portfolioTotal}</p>
                <p className="num mt-1 text-2xl font-bold text-text">
                  {formatNumber(total)} {dict.common.sum}
                </p>
                {usd ? <p className="num text-sm text-muted">≈ ${formatNumber(total / usd)}</p> : null}
              </div>
            )}
            <AddAssetForm disabled={items.length >= MAX_PORTFOLIO_ITEMS} onAdd={(item) => update([...items, item])} />
            {dirty && (
              <p role="status" className="text-sm font-medium text-warning">
                {t.portfolioUnsaved}
              </p>
            )}
            {rows.length ? (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {rows.map(({ item, value, diff, pct }) => (
                  <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                    <CurrencyBadge code={item.sym} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-text">{item.sym}</p>
                      <p className="num text-xs text-muted">
                        {formatNumber(item.amt, item.amt < 1 ? 6 : 2)}
                        {item.buyPrice > 0 && ` × ${formatNumber(item.buyPrice, item.buyPrice < 100 ? 2 : 0)} ${dict.common.sum}`}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="num font-semibold text-text">{value !== null ? `${formatNumber(value)} ${dict.common.sum}` : "—"}</p>
                      {diff !== null && (
                        <p className="text-xs">
                          <span className="sr-only">{t.profitLoss}: </span>
                          <ChangeIndicator diff={diff} digits={0} pct={pct} />
                        </p>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => update(items.filter((entry) => entry.id !== item.id))}
                      aria-label={fill(t.removeAsset, { code: item.sym })}
                    >
                      <span aria-hidden="true" className="text-lg leading-none">
                        ×
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t.portfolioEmpty}</p>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
