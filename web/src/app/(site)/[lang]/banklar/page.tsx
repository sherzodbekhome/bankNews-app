import type { Metadata } from "next";
import { isLang, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { getBuildData } from "@/lib/rates/build-data";
import { Card } from "@/components/ui/card";
import { MarketProvider } from "@/components/site/market-provider";
import { PageIntro } from "@/components/site/page-intro";
import { BanksMatrix } from "@/components/site/banks-matrix";
import { DataStatus } from "@/components/site/data-status";
import { pageMetadata } from "@/components/site/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]/banklar">): Promise<Metadata> {
  const { lang } = await params;
  const code: Lang = isLang(lang) ? lang : "uz";
  const dict = await getDictionary(code);
  return pageMetadata({ lang: code, path: "/banklar/", title: dict.seo.banksTitle, description: dict.seo.banksDescription });
}

export default async function BanksPage({ params }: PageProps<"/[lang]/banklar">) {
  const { lang: rawLang } = await params;
  const lang: Lang = isLang(rawLang) ? rawLang : "uz";
  const dict = await getDictionary(lang);
  const data = getBuildData();

  return (
    <MarketProvider initial={data}>
      <PageIntro
        crumbsLabel={dict.site.breadcrumbs}
        crumbs={[
          { label: dict.nav.home, href: `/${lang}/` },
          { label: dict.nav.banks, href: `/${lang}/banklar/` },
        ]}
        title={dict.banksPage.title}
        lead={dict.banksPage.lead}
        aside={<DataStatus className="lg:text-right" />}
      />
      <div className="mx-auto max-w-7xl px-4 py-8">
        <Card className="py-5">
          <BanksMatrix />
        </Card>
      </div>
    </MarketProvider>
  );
}
