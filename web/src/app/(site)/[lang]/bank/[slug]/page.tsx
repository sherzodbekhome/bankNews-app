import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLang, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { fill } from "@/i18n/fill";
import { getBuildData } from "@/lib/rates/build-data";
import { findBank, listBanks } from "@/lib/rates/derive";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { MarketProvider } from "@/components/site/market-provider";
import { PageIntro } from "@/components/site/page-intro";
import { BankOverview } from "@/components/site/bank-overview";
import { BankProducts } from "@/components/site/bank-products";
import { DataStatus } from "@/components/site/data-status";
import { JsonLd } from "@/components/site/json-ld";
import { absoluteUrl, pageMetadata } from "@/components/site/seo";

// Har bir bank uchun statik sahifa (banks_data.json dagi nomlardan slug). Yangi bank keyingi build'da qo'shiladi.
export const dynamicParams = false;

export function generateStaticParams() {
  return listBanks(getBuildData()).map((bank) => ({ slug: bank.slug }));
}

async function resolve(params: PageProps<"/[lang]/bank/[slug]">["params"]) {
  const { lang: rawLang, slug } = await params;
  const lang: Lang = isLang(rawLang) ? rawLang : "uz";
  return { lang, slug, bank: findBank(getBuildData(), slug), dict: await getDictionary(lang) };
}

export async function generateMetadata({ params }: PageProps<"/[lang]/bank/[slug]">): Promise<Metadata> {
  const { lang, slug, bank, dict } = await resolve(params);
  if (!bank) return {};
  return pageMetadata({
    lang,
    path: `/bank/${slug}/`,
    title: fill(dict.seo.bankTitle, { name: bank.name }),
    description: fill(dict.seo.bankDescription, { name: bank.name }),
  });
}

export default async function BankPage({ params }: PageProps<"/[lang]/bank/[slug]">) {
  const { lang, slug, bank, dict } = await resolve(params);
  if (!bank) notFound();
  const data = getBuildData();
  const others = listBanks(data).filter((other) => other.slug !== slug);
  const t = dict.bankPage;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BankOrCreditUnion",
    name: bank.name,
    url: absoluteUrl(`/${lang}/bank/${slug}/`),
    areaServed: "UZ",
    currenciesAccepted: "UZS, USD, EUR, RUB",
  };

  return (
    <MarketProvider initial={data}>
      <PageIntro
        crumbsLabel={dict.site.breadcrumbs}
        crumbs={[
          { label: dict.nav.home, href: `/${lang}/` },
          { label: dict.nav.banks, href: `/${lang}/banklar/` },
          { label: bank.name, href: `/${lang}/bank/${slug}/` },
        ]}
        title={fill(t.h1, { name: bank.name })}
        lead={fill(t.lead, { name: bank.name })}
        aside={
          <Link href={`/${lang}/banklar/`} className={buttonClasses("outline", "md")}>
            {t.allBanksLink}
          </Link>
        }
      />
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8">
        <section aria-labelledby="bank-rates-title" className="flex flex-col gap-3">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <h2 id="bank-rates-title" className="text-lg font-bold text-text">
              {t.ratesTitle}
            </h2>
            <DataStatus />
          </div>
          <BankOverview slug={slug} initial={bank} />
        </section>
        <BankProducts slug={slug} />
        <Card>
          <CardHeader title={t.otherBanks} />
          <CardBody>
            <ul className="flex flex-wrap gap-2">
              {others.map((other) => (
                <li key={other.slug}>
                  <Link
                    href={`/${lang}/bank/${other.slug}/`}
                    className="inline-flex rounded-full border border-line px-3 py-1.5 text-sm text-text transition hover:bg-surface-2"
                  >
                    {other.name}
                  </Link>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>
      <JsonLd data={jsonLd} />
    </MarketProvider>
  );
}
