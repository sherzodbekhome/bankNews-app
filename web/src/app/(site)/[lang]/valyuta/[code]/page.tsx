import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLang, type Lang } from "@/i18n/config";
import { getDictionary, type Dictionary } from "@/i18n/get-dictionary";
import { fill } from "@/i18n/fill";
import { CURRENCIES, type CurrencyCode } from "@/lib/config";
import { formatRate } from "@/lib/format";
import { getBuildData } from "@/lib/rates/build-data";
import { bestSell, cbuFromBanksData, isCurrencyCode } from "@/lib/rates/derive";
import { isBankCurrency, type BanksData } from "@/lib/rates/types";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { MarketProvider } from "@/components/site/market-provider";
import { PageIntro } from "@/components/site/page-intro";
import { CurrencyRateHero } from "@/components/site/currency-rate-hero";
import { CurrencyHistory } from "@/components/site/currency-history";
import { BankRatesTable } from "@/components/site/bank-rates-table";
import { Converter } from "@/components/site/converter";
import { DataStatus } from "@/components/site/data-status";
import { FaqList, type FaqItem } from "@/components/site/faq-list";
import { CurrencyBadge } from "@/components/site/currency-badge";
import { pageMetadata } from "@/components/site/seo";

// 9 valyuta × 3 til = 27 ta statik sahifa; boshqa kod — 404
export const dynamicParams = false;

export function generateStaticParams() {
  return CURRENCIES.map((code) => ({ code: code.toLowerCase() }));
}

async function resolve(params: PageProps<"/[lang]/valyuta/[code]">["params"]) {
  const { lang: rawLang, code: rawCode } = await params;
  const lang: Lang = isLang(rawLang) ? rawLang : "uz";
  const code = rawCode.toUpperCase();
  return { lang, code: isCurrencyCode(code) ? code : null, dict: await getDictionary(lang) };
}

export async function generateMetadata({ params }: PageProps<"/[lang]/valyuta/[code]">): Promise<Metadata> {
  const { lang, code, dict } = await resolve(params);
  if (!code) return {};
  const values = { title: dict.currencyRate[code], name: dict.currencies[code], code };
  return pageMetadata({
    lang,
    path: `/valyuta/${code.toLowerCase()}/`,
    title: fill(dict.seo.currencyTitle, values),
    description: fill(dict.seo.currencyDescription, values),
  });
}

// FAQ javoblari build ma'lumotidan: raqam statik HTML va JSON-LD da bo'lishi uchun
function faqItems(dict: Dictionary, code: CurrencyCode, data: BanksData): FaqItem[] {
  const cbu = isBankCurrency(code) ? cbuFromBanksData(data)[code] : undefined;
  const seller = isBankCurrency(code) ? bestSell(data.data[code]) : null;
  const t = dict.faq;
  return [
    { question: fill(t.q1, { code }), answer: cbu ? fill(t.a1, { code, rate: formatRate(cbu.rate) }) : fill(t.a1Generic, { code }) },
    {
      question: fill(t.q2, { code }),
      answer: seller ? fill(t.a2, { bank: seller.name, rate: formatRate(seller.sell) }) : fill(t.a2Generic, { code }),
    },
    { question: t.q3, answer: t.a3 },
    { question: t.q4, answer: t.a4 },
  ];
}

export default async function CurrencyPage({ params }: PageProps<"/[lang]/valyuta/[code]">) {
  const { lang, code, dict } = await resolve(params);
  if (!code) notFound();
  const data = getBuildData();
  const t = dict.currencyPage;
  const values = { title: dict.currencyRate[code], name: dict.currencies[code], code };

  return (
    <MarketProvider initial={data}>
      <PageIntro
        crumbsLabel={dict.site.breadcrumbs}
        crumbs={[
          { label: dict.nav.home, href: `/${lang}/` },
          { label: dict.currencyRate[code], href: `/${lang}/valyuta/${code.toLowerCase()}/` },
        ]}
        title={
          <span className="flex items-center gap-3">
            <CurrencyBadge code={code} size="lg" />
            {fill(t.h1, values)}
          </span>
        }
        lead={fill(t.lead, values)}
        aside={<CurrencyRateHero code={code} />}
      />
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <CurrencyHistory code={code} />
          {isBankCurrency(code) ? (
            <Card>
              <CardHeader title={fill(t.banksTitle, { code })} description={t.banksDesc} />
              <div className="pt-3 pb-2">
                <BankRatesTable code={code} />
              </div>
            </Card>
          ) : (
            <Notice tone="info">{dict.rates.noBankRates}</Notice>
          )}
          <FaqList title={t.faqTitle} items={faqItems(dict, code, data)} />
        </div>
        <aside className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader title={fill(t.converterTitle, { code })} />
            <CardBody>
              <Converter defaultFrom={code} defaultTo="UZS" defaultAmount="100" />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={t.otherCurrencies} />
            <CardBody>
              <ul className="grid grid-cols-2 gap-2">
                {CURRENCIES.filter((other) => other !== code).map((other) => (
                  <li key={other}>
                    <Link
                      href={`/${lang}/valyuta/${other.toLowerCase()}/`}
                      className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm font-semibold text-text transition hover:bg-surface-2"
                    >
                      <CurrencyBadge code={other} size="sm" />
                      {other}
                    </Link>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
          <DataStatus className="px-1" />
        </aside>
      </div>
    </MarketProvider>
  );
}
