import type { Metadata } from "next";
import { isLang, type Lang } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageIntro } from "@/components/site/page-intro";
import { AboutContacts } from "@/components/site/about-contacts";
import { pageMetadata } from "@/components/site/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]/haqida">): Promise<Metadata> {
  const { lang } = await params;
  const code: Lang = isLang(lang) ? lang : "uz";
  const dict = await getDictionary(code);
  return pageMetadata({ lang: code, path: "/haqida/", title: dict.seo.aboutTitle, description: dict.seo.aboutDescription });
}

export default async function AboutPage({ params }: PageProps<"/[lang]/haqida">) {
  const { lang: rawLang } = await params;
  const lang: Lang = isLang(rawLang) ? rawLang : "uz";
  const dict = await getDictionary(lang);
  const t = dict.aboutPage;
  return (
    <>
      <PageIntro
        crumbsLabel={dict.site.breadcrumbs}
        crumbs={[
          { label: dict.nav.home, href: `/${lang}/` },
          { label: t.title, href: `/${lang}/haqida/` },
        ]}
        title={t.title}
        lead={t.lead}
      />
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {t.sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-lg font-bold text-text">{section.title}</h2>
              <p className="mt-2 max-w-3xl leading-relaxed text-muted">{section.body}</p>
            </section>
          ))}
          <section>
            <h2 className="text-lg font-bold text-text">{t.disclaimerTitle}</h2>
            <p className="mt-2 max-w-3xl leading-relaxed text-muted">{dict.footer.disclaimer}</p>
          </section>
        </div>
        <aside>
          <Card>
            <CardHeader title={t.contactsTitle} />
            <CardBody>
              <AboutContacts />
            </CardBody>
          </Card>
        </aside>
      </div>
    </>
  );
}
