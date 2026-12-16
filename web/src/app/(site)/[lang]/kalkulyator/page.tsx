import type { Metadata } from "next";
import { isLang, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { getBuildData } from "@/lib/rates/build-data";
import { MarketProvider } from "@/components/site/market-provider";
import { PageIntro } from "@/components/site/page-intro";
import { CalculatorTabs } from "@/components/site/calculator/calculator-tabs";
import { pageMetadata } from "@/components/site/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]/kalkulyator">): Promise<Metadata> {
  const { lang } = await params;
  const code: Lang = isLang(lang) ? lang : "uz";
  const dict = await getDictionary(code);
  return pageMetadata({ lang: code, path: "/kalkulyator/", title: dict.seo.calcTitle, description: dict.seo.calcDescription });
}

export default async function CalculatorPage({ params }: PageProps<"/[lang]/kalkulyator">) {
  const { lang: rawLang } = await params;
  const lang: Lang = isLang(rawLang) ? rawLang : "uz";
  const dict = await getDictionary(lang);
  return (
    <MarketProvider initial={getBuildData()}>
      <PageIntro
        crumbsLabel={dict.site.breadcrumbs}
        crumbs={[
          { label: dict.nav.home, href: `/${lang}/` },
          { label: dict.nav.calculator, href: `/${lang}/kalkulyator/` },
        ]}
        title={dict.calc.title}
        lead={dict.calc.lead}
      />
      <div className="mx-auto max-w-7xl px-4 py-8">
        <CalculatorTabs />
      </div>
    </MarketProvider>
  );
}
