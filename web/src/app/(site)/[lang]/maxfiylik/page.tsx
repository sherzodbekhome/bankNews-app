import type { Metadata } from "next";
import Link from "next/link";
import { isLang, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { PageIntro } from "@/components/site/page-intro";
import { pageMetadata } from "@/components/site/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]/maxfiylik">): Promise<Metadata> {
  const { lang } = await params;
  const code: Lang = isLang(lang) ? lang : "uz";
  const dict = await getDictionary(code);
  return pageMetadata({ lang: code, path: "/maxfiylik/", title: dict.seo.privacyTitle, description: dict.seo.privacyDescription });
}

// Matn lib/analytics.ts dagi haqiqiy yig'iladigan maydonlarga mos: tasodifiy qurilma ID, sahifa, til, qurilma turi; IP yo'q
export default async function PrivacyPage({ params }: PageProps<"/[lang]/maxfiylik">) {
  const { lang: rawLang } = await params;
  const lang: Lang = isLang(rawLang) ? rawLang : "uz";
  const dict = await getDictionary(lang);
  const t = dict.privacyPage;
  return (
    <>
      <PageIntro
        crumbsLabel={dict.site.breadcrumbs}
        crumbs={[
          { label: dict.nav.home, href: `/${lang}/` },
          { label: t.title, href: `/${lang}/maxfiylik/` },
        ]}
        title={t.title}
        lead={t.lead}
      />
      <article className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
        <p className="text-sm text-muted">{t.updated}</p>
        {t.sections.map((section, index) => (
          <section key={section.title}>
            <h2 className="text-lg font-bold text-text">
              {index + 1}. {section.title}
            </h2>
            <p className="mt-2 leading-relaxed text-muted">{section.body}</p>
          </section>
        ))}
        <p className="text-sm">
          <Link href={`/${lang}/haqida/`} className="font-semibold text-primary hover:underline">
            {dict.aboutPage.contactsTitle} →
          </Link>
        </p>
      </article>
    </>
  );
}
