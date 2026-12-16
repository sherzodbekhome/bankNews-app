import type { Metadata } from "next";
import "./globals.css";
import { inter } from "@/lib/fonts";
import { ThemeScript } from "@/components/theme/theme-script";
import { BASE_PATH } from "@/lib/config";

// Bir nechta root layout bor (sayt / admin / "/"), shuning uchun 404 sahifa alohida to'liq HTML
export const metadata: Metadata = {
  title: "404 — BankNews",
  robots: { index: false },
};

export default function GlobalNotFound() {
  return (
    <html lang="uz" className={inter.variable} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-bg p-6 text-center font-sans text-text antialiased">
        <p className="num text-6xl font-bold text-primary">404</p>
        <p className="text-lg font-semibold">Sahifa topilmadi · Страница не найдена · Page not found</p>
        <nav className="mt-2 flex gap-3 text-sm font-semibold">
          <a href={`${BASE_PATH}/uz/`} className="text-primary hover:underline">Bosh sahifa</a>
          <a href={`${BASE_PATH}/ru/`} className="text-primary hover:underline">Главная</a>
          <a href={`${BASE_PATH}/en/`} className="text-primary hover:underline">Home</a>
        </nav>
      </body>
    </html>
  );
}
