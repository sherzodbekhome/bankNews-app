import type { Metadata } from "next";
import { isLang, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { getBuildData } from "@/lib/rates/build-data";
import { MarketProvider } from "@/components/site/market-provider";
import { PageIntro } from "@/components/site/page-intro";
import { CabinetView } from "@/components/site/cabinet/cabinet-view";
import { pageMetadata } from "@/components/site/seo";

// Shaxsiy sahifa — qidiruv tizimlariga kerak emas
export async function generateMetadata({ params }: PageProps<"/[lang]/kabinet">): Promise<Metadata> {
  const { lang } = await params;
  const code: Lang = isLang(lang) ? lang : "uz";
  const dict = await getDictionary(code);
  return pageMetadata({ lang: code, path: "/kabinet/", title: dict.seo.cabinetTitle, description: dict.cabinet.guestText, noindex: true });
}

export default async function CabinetPage({ params }: PageProps<"/[lang]/kabinet">) {
  const { lang: rawLang } = await params;
  const lang: Lang = isLang(rawLang) ? rawLang : "uz";
  const dict = await getDictionary(lang);
  return (
    <MarketProvider initial={getBuildData()}>
      <PageIntro
        crumbsLabel={dict.site.breadcrumbs}
        crumbs={[
          { label: dict.nav.home, href: `/${lang}/` },
          { label: dict.nav.account, href: `/${lang}/kabinet/` },
        ]}
        title={dict.cabinet.title}
      />
      <div className="mx-auto max-w-7xl px-4 py-8">
        <CabinetView />
      </div>
    </MarketProvider>
  );
}
