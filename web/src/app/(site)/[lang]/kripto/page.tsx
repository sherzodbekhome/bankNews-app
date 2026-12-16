import type { Metadata } from "next";
import { isLang, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { getBuildData } from "@/lib/rates/build-data";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { MarketProvider } from "@/components/site/market-provider";
import { PageIntro } from "@/components/site/page-intro";
import { CryptoTable } from "@/components/site/crypto-table";
import { pageMetadata } from "@/components/site/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]/kripto">): Promise<Metadata> {
  const { lang } = await params;
  const code: Lang = isLang(lang) ? lang : "uz";
  const dict = await getDictionary(code);
  return pageMetadata({ lang: code, path: "/kripto/", title: dict.seo.cryptoTitle, description: dict.seo.cryptoDescription });
}

export default async function CryptoPage({ params }: PageProps<"/[lang]/kripto">) {
  const { lang: rawLang } = await params;
  const lang: Lang = isLang(rawLang) ? rawLang : "uz";
  const dict = await getDictionary(lang);
  return (
    <MarketProvider initial={getBuildData()}>
      <PageIntro
        crumbsLabel={dict.site.breadcrumbs}
        crumbs={[
          { label: dict.nav.home, href: `/${lang}/` },
          { label: dict.nav.crypto, href: `/${lang}/kripto/` },
        ]}
        title={dict.cryptoPage.title}
        lead={dict.cryptoPage.lead}
      />
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8">
        <Card className="py-5">
          <CryptoTable />
        </Card>
        <Notice tone="warning">{dict.cryptoPage.note}</Notice>
      </div>
    </MarketProvider>
  );
}
