import type { Metadata } from "next";
import type { ReactNode } from "react";
import "../../globals.css";
import { inter } from "@/lib/fonts";
import { getDictionary } from "@/i18n/get-dictionary";
import { ThemeScript } from "@/components/theme/theme-script";
import { Providers } from "@/components/providers";
import { AdminShell } from "@/components/admin/admin-shell";

// Admin panel faqat o'zbekcha va qidiruv tizimlariga ko'rinmaydi
export const metadata: Metadata = {
  title: { default: "Admin panel — BankNews", template: "%s — BankNews Admin" },
  robots: { index: false, follow: false, nocache: true },
};

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const dict = await getDictionary("uz");
  return (
    <html lang="uz" className={inter.variable} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-dvh bg-bg font-sans text-text antialiased">
        <Providers lang="uz" dict={dict}>
          <AdminShell>{children}</AdminShell>
        </Providers>
      </body>
    </html>
  );
}
