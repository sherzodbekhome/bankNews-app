import type { Metadata } from "next";
import type { ReactNode } from "react";
import "../globals.css";
import { inter } from "@/lib/fonts";
import { ThemeScript } from "@/components/theme/theme-script";
import { SITE_URL } from "@/lib/config";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "BankNews",
  description: "Oʻzbekiston banklari valyuta kurslari · Курсы валют банков Узбекистана · Uzbekistan bank exchange rates",
};

// Faqat "/" uchun: tilni tanlab /uz/, /ru/ yoki /en/ ga yo'naltiradi
export default function RootRedirectLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="uz" className={inter.variable} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-dvh bg-bg font-sans text-text antialiased">{children}</body>
    </html>
  );
}
