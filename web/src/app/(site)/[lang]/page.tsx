import type { Metadata } from "next";
import Link from "next/link";
import { isLang, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { getBuildData } from "@/lib/rates/build-data";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { MarketProvider } from "@/components/site/market-provider";
import { CbuCards } from "@/components/site/cbu-cards";
import { BestRates } from "@/components/site/best-rates";
import { CurrencyTable } from "@/components/site/currency-table";
import { Converter } from "@/components/site/converter";
import { DataStatus } from "@/components/site/data-status";
import { AiTeaser, CalcTeaser, MarketsTeaser } from "@/components/site/home-teasers";
import { JsonLd } from "@/components/site/json-ld";
import { absoluteUrl, pageMetadata } from "@/components/site/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  const code: Lang = isLang(lang) ? lang : "uz";
  const dict = await getDictionary(code);
  return pageMetadata({ lang: code, path: "/", description: dict.seo.homeDescription });
}

export default async function HomePage({ params }: PageProps<"/[lang]">) {
  const { lang: rawLang } = await params;
  const lang: Lang = isLang(rawLang) ? rawLang : "uz";
  const dict = await getDictionary(lang);
  const data = getBuildData();

  // Qidiruv tizimlari uchun: sayt nomi va tashkilot
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: dict.meta.siteName,
      url: absoluteUrl(`/${lang}/`),
      inLanguage: lang,
      description: dict.seo.homeDescription,
    },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: dict.meta.siteName,
      url: absoluteUrl("/"),
    },
  ];

  return (
    <MarketProvider initial={data}>
      <section className="bg-[#102a4c] text-white">
        <div className="mx-auto max-w-7xl px-4 pt-8 pb-24 sm:pt-10">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <p className="text-sm font-semibold tracking-wide text-[#d4a843] uppercase">{dict.home.cbuTitle}</p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{dict.home.title}</h1>
              <p className="mt-3 text-base text-white/80">{dict.home.subtitle}</p>
            </div>
            <DataStatus tone="inverse" className="lg:text-right" />
          </div>
        </div>
      </section>

      <div className="mx-auto -mt-16 max-w-7xl px-4">
        <CbuCards />
      </div>

      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <Card>
            <CardHeader
              title={dict.home.bestTitle}
              description={dict.home.bestDesc}
              action={
                <Link href={`/${lang}/banklar/`} className={buttonClasses("outline", "sm")}>
                  {dict.home.allBanks}
                </Link>
              }
            />
            <CardBody>
              <BestRates />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={dict.home.allTitle} description={dict.home.allDesc} />
            <div className="pt-3 pb-2">
              <CurrencyTable />
            </div>
          </Card>
        </div>
        <aside className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader title={dict.converter.title} />
            <CardBody>
              <Converter />
            </CardBody>
          </Card>
          <MarketsTeaser />
          <AiTeaser />
          <CalcTeaser />
        </aside>
      </div>
      <JsonLd data={jsonLd} />
    </MarketProvider>
  );
}
