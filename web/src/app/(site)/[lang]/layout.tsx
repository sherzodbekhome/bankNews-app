import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "../../globals.css";
import { inter } from "@/lib/fonts";
import { SITE_URL } from "@/lib/config";
import { HTML_LANG, LANGS, isLang } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { ThemeScript } from "@/components/theme/theme-script";
import { Providers } from "@/components/providers";
import { AnalyticsTracker } from "@/components/analytics-tracker";
import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";

// Statik eksport: faqat uz/ru/en sahifalari yaratiladi, boshqa til — 404
export const dynamicParams = false;

export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  const dict = await getDictionary(lang);
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: `${dict.meta.siteName} — ${dict.meta.tagline}`, template: `%s — ${dict.meta.siteName}` },
    description: dict.meta.description,
    applicationName: dict.meta.siteName,
    alternates: {
      canonical: `/${lang}/`,
      languages: Object.fromEntries(LANGS.map((l) => [HTML_LANG[l], `/${l}/`])),
    },
    openGraph: {
      type: "website",
      siteName: dict.meta.siteName,
      title: dict.meta.siteName,
      description: dict.meta.description,
      locale: lang,
    },
  };
}

export default async function SiteLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <html lang={HTML_LANG[lang]} className={inter.variable} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="flex min-h-dvh flex-col bg-bg font-sans text-text antialiased">
        <Providers lang={lang} dict={dict}>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-xl focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-fg"
          >
            {dict.nav.skipToContent}
          </a>
          <SiteHeader />
          <main id="main" className="flex-1">
            {children}
          </main>
          <SiteFooter />
          <AnalyticsTracker lang={lang} />
        </Providers>
      </body>
    </html>
  );
}
