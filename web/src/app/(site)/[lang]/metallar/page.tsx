import type { Metadata } from "next";
import { isLang, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { getBuildData } from "@/lib/rates/build-data";
import { Notice } from "@/components/ui/notice";
import { MarketProvider } from "@/components/site/market-provider";
import { PageIntro } from "@/components/site/page-intro";
import { MetalsBoard } from "@/components/site/metals-board";
import { pageMetadata } from "@/components/site/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]/metallar">): Promise<Metadata> {
  const { lang } = await params;
  const code: Lang = isLang(lang) ? lang : "uz";
  const dict = await getDictionary(code);
  return pageMetadata({ lang: code, path: "/metallar/", title: dict.seo.metalsTitle, description: dict.seo.metalsDescription });
}

export default async function MetalsPage({ params }: PageProps<"/[lang]/metallar">) {
  const { lang: rawLang } = await params;
  const lang: Lang = isLang(rawLang) ? rawLang : "uz";
  const dict = await getDictionary(lang);
  return (
    <MarketProvider initial={getBuildData()}>
      <PageIntro
        crumbsLabel={dict.site.breadcrumbs}
        crumbs={[
          { label: dict.nav.home, href: `/${lang}/` },
          { label: dict.nav.metals, href: `/${lang}/metallar/` },
        ]}
        title={dict.metalsPage.title}
        lead={dict.metalsPage.lead}
      />
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8">
        <MetalsBoard />
        <Notice>{dict.metalsPage.note}</Notice>
      </div>
    </MarketProvider>
  );
}
