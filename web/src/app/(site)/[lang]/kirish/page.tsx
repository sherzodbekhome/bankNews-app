import type { Metadata } from "next";
import { isLang } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { LoginPage } from "./login-page";

export async function generateMetadata({ params }: PageProps<"/[lang]/kirish">): Promise<Metadata> {
  const { lang } = await params;
  const dict = await getDictionary(isLang(lang) ? lang : "uz");
  return { title: dict.nav.login, robots: { index: false }, alternates: { canonical: `/${lang}/kirish/` } };
}

export default function Page() {
  return <LoginPage />;
}
