import type { Metadata } from "next";
import { isLang, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { PageIntro } from "@/components/site/page-intro";
import { AiAnalysis } from "@/components/site/ai-analysis";
import { pageMetadata } from "@/components/site/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]/tahlil">): Promise<Metadata> {
  const { lang } = await params;
  const code: Lang = isLang(lang) ? lang : "uz";
  const dict = await getDictionary(code);
  return pageMetadata({ lang: code, path: "/tahlil/", title: dict.seo.analysisTitle, description: dict.seo.analysisDescription });
}

// Tahlil matni serverda (Gemini) har 30 daqiqada yangilanadi — sahifa faqat brauzerda oladi
export default async function AnalysisPage({ params }: PageProps<"/[lang]/tahlil">) {
  const { lang: rawLang } = await params;
  const lang: Lang = isLang(rawLang) ? rawLang : "uz";
  const dict = await getDictionary(lang);
  return (
    <>
      <PageIntro
        crumbsLabel={dict.site.breadcrumbs}
        crumbs={[
          { label: dict.nav.home, href: `/${lang}/` },
          { label: dict.nav.analysis, href: `/${lang}/tahlil/` },
        ]}
        title={dict.analysisPage.title}
        lead={dict.analysisPage.lead}
      />
      <div className="mx-auto max-w-7xl px-4 py-8">
        <AiAnalysis />
      </div>
    </>
  );
}
