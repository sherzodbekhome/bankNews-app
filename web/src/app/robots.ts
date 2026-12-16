import type { MetadataRoute } from "next";
import { LANGS } from "@/i18n/config";
import { BASE_PATH } from "@/lib/config";
import { absoluteUrl } from "@/components/site/seo";

export const dynamic = "force-static";

// Admin panel va shaxsiy sahifalar qidiruvga chiqmasin
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: `${BASE_PATH}/`,
      disallow: [`${BASE_PATH}/admin/`, ...LANGS.flatMap((lang) => [`${BASE_PATH}/${lang}/kirish/`, `${BASE_PATH}/${lang}/kabinet/`])],
    },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
