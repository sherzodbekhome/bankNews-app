"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/i18n-provider";
import { usePublicConfig } from "@/lib/public-config";
import { ozToGram } from "@/lib/calc/convert";
import { formatNumber, formatPercent } from "@/lib/format";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useMarket } from "./market-provider";
import { CurrencyBadge } from "./currency-badge";

// Bosh sahifaning o'ng ustunidagi qisqa bloklar: metallar/kripto, AI tahlil, kalkulyatorlar
export function MarketsTeaser() {
  const { dict, lang } = useI18n();
  const { data, cbu } = useMarket();
  const gold = data.metals.XAU;
  const usd = cbu.USD?.rate;
  const goldGramUzs = gold && usd ? ozToGram(gold.usd) * usd : null;
  return (
    <Card>
      <CardHeader title={dict.home.marketsTitle} />
      <CardBody className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <CurrencyBadge code="XAU" />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted">{dict.home.goldPerGram}</p>
            <p className="num text-lg font-bold text-text">
              {goldGramUzs ? `${formatNumber(goldGramUzs)} ${dict.common.sum}` : "—"}
            </p>
          </div>
          {gold && (
            <span className="text-sm">
              <span className={gold.change >= 0 ? "num font-semibold text-success" : "num font-semibold text-danger"}>
                <span aria-hidden="true">{gold.change >= 0 ? "▲ " : "▼ "}</span>
                {formatPercent(gold.change)}
              </span>
            </span>
          )}
        </div>
        <p className="text-sm text-muted">{dict.home.cryptoText}</p>
        <div className="flex flex-wrap gap-2">
          <Link href={`/${lang}/metallar/`} className={buttonClasses("outline", "sm")}>
            {dict.home.metalsCta}
          </Link>
          <Link href={`/${lang}/kripto/`} className={buttonClasses("outline", "sm")}>
            {dict.home.cryptoCta}
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}

export function AiTeaser() {
  const { dict, lang } = useI18n();
  const config = usePublicConfig();
  // Admin AI ni o'chirgan bo'lsa — reklama qilmaymiz
  if (config && !config.ai_enabled) return null;
  return (
    <Card className="overflow-hidden">
      <div className="bg-[#102a4c] px-5 py-4 text-white">
        <p className="text-xs font-semibold tracking-wide text-[#d4a843] uppercase">AI</p>
        <h2 className="mt-1 text-base font-bold">{dict.home.aiTitle}</h2>
      </div>
      <CardBody className="flex flex-col gap-3">
        <p className="text-sm text-muted">{dict.home.aiText}</p>
        <Link href={`/${lang}/tahlil/`} className={buttonClasses("primary", "sm", "self-start")}>
          {dict.home.aiCta}
        </Link>
      </CardBody>
    </Card>
  );
}

export function CalcTeaser() {
  const { dict, lang } = useI18n();
  const items = [
    { hash: "kredit", label: dict.calc.tabCredit },
    { hash: "depozit", label: dict.calc.tabDeposit },
    { hash: "maosh", label: dict.calc.tabSalary },
  ];
  return (
    <Card>
      <CardHeader title={dict.home.calcTitle} description={dict.home.calcText} />
      <CardBody className="flex flex-wrap gap-2">
        {items.map((item) => (
          <Link key={item.hash} href={`/${lang}/kalkulyator/#${item.hash}`} className={buttonClasses("secondary", "sm")}>
            {item.label}
          </Link>
        ))}
      </CardBody>
    </Card>
  );
}
