"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { LANGS, LANG_NAMES, type Lang } from "@/i18n/config";
import { useAuth } from "@/lib/auth/auth-provider";
import { usePublicConfig } from "@/lib/public-config";
import { BASE_PATH } from "@/lib/config";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/lib/cn";

// Tilni almashtirganda foydalanuvchi o'sha sahifada qoladi: /uz/banklar/ → /ru/banklar/
function swapLang(pathname: string, next: Lang) {
  return pathname.replace(/^\/(uz|ru|en)(?=\/|$)/, `/${next}`) || `/${next}/`;
}

export function SiteHeader() {
  const { dict, lang } = useI18n();
  const pathname = usePathname();
  const { status, user } = useAuth();
  // Menyu qaysi sahifada ochilganini eslaymiz: sahifa almashsa u o'z-o'zidan yopiq hisoblanadi
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuOpen = menuPath === pathname;
  const toggleMenu = () => setMenuPath(menuOpen ? null : pathname);

  const links = [
    { href: `/${lang}/`, label: dict.nav.home },
    { href: `/${lang}/banklar/`, label: dict.nav.banks },
    { href: `/${lang}/kalkulyator/`, label: dict.nav.calculator },
    { href: `/${lang}/kripto/`, label: dict.nav.crypto },
    { href: `/${lang}/metallar/`, label: dict.nav.metals },
    { href: `/${lang}/tahlil/`, label: dict.nav.analysis },
  ];
  const isActive = (href: string) => (href === `/${lang}/` ? pathname === href || pathname === `/${lang}` : pathname.startsWith(href));

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-surface/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4">
        <Link href={`/${lang}/`} className="flex items-center gap-2 font-bold text-text">
          {/* Brend belgisi har ikki mavzuda bir xil: navy fon + oltin harflar */}
          <span className="flex size-8 items-center justify-center rounded-lg bg-[#102a4c] text-sm text-[#d4a843] ring-1 ring-white/10" aria-hidden="true">
            BN
          </span>
          <span className="text-lg">{dict.meta.siteName}</span>
        </Link>

        <nav aria-label={dict.nav.menu} className="ml-4 hidden items-center gap-1 lg:flex">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={isActive(link.href) ? "page" : undefined}
              className={cn(
                "rounded-lg px-3 py-2 text-sm font-semibold transition",
                isActive(link.href) ? "bg-primary-soft text-primary" : "text-muted hover:bg-surface-2 hover:text-text",
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex min-w-0 items-center gap-1">
          <label className="sr-only" htmlFor="site-lang">
            {dict.lang.label}
          </label>
          {/* Qisqa kod (UZ/RU/EN) — sarlavha 360px telefonga ham sig'adi; to'liq nom title'da */}
          <select
            id="site-lang"
            value={lang}
            title={LANG_NAMES[lang]}
            onChange={(e) => {
              // To'liq yuklash (router.push emas): boshqa til — [lang] root layout qaytadan quriladi va React <html> ni
              // qayta o'rnatganda ThemeScript qo'ygan "dark" klassi tushib qolardi (qorong'i mavzu yorug'ga o'tib ketardi)
              const next = swapLang(pathname, e.target.value as Lang);
              // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- to'liq yuklash ataylab (yuqoridagi izoh)
              window.location.assign(`${BASE_PATH}${next}${window.location.search}${window.location.hash}`);
            }}
            className="h-10 rounded-xl border border-line bg-surface px-2 text-sm font-semibold text-text"
          >
            {LANGS.map((l) => (
              <option key={l} value={l} title={LANG_NAMES[l]}>
                {l.toUpperCase()}
              </option>
            ))}
          </select>
          <ThemeToggle labels={dict.theme} />
          {/* display klasslari to'qnashmasligi uchun yashirish alohida o'ramda */}
          <div className="hidden sm:block">
            {status === "authenticated" ? (
              <Link href={`/${lang}/kabinet/`} className={buttonClasses("secondary", "md", "max-w-40")}>
                <span className="truncate">{user?.name?.split(" ")[0] || dict.nav.account}</span>
              </Link>
            ) : (
              <Link href={`/${lang}/kirish/`} className={buttonClasses("primary", "md")}>
                {dict.nav.login}
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={toggleMenu}
            aria-expanded={menuOpen}
            aria-controls="site-mobile-menu"
            aria-label={menuOpen ? dict.nav.closeMenu : dict.nav.menu}
            className="inline-flex size-10 items-center justify-center rounded-xl text-text hover:bg-surface-2 lg:hidden"
          >
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              {menuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav id="site-mobile-menu" aria-label={dict.nav.menu} className="border-t border-line bg-surface px-4 py-3 lg:hidden">
          <ul className="flex flex-col gap-1">
            {links.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={isActive(link.href) ? "page" : undefined}
                  className={cn(
                    "block rounded-lg px-3 py-2.5 font-semibold",
                    isActive(link.href) ? "bg-primary-soft text-primary" : "text-text hover:bg-surface-2",
                  )}
                >
                  {link.label}
                </Link>
              </li>
            ))}
            <li className="mt-2 sm:hidden">
              <Link
                href={status === "authenticated" ? `/${lang}/kabinet/` : `/${lang}/kirish/`}
                className={buttonClasses("primary", "lg", "w-full")}
              >
                {status === "authenticated" ? dict.nav.account : dict.nav.login}
              </Link>
            </li>
          </ul>
        </nav>
      )}
      <MaintenanceBanner label={dict.site.maintenance} />
    </header>
  );
}

// Admin "Texnik xabar" maydonini to'ldirsa (masalan, ma'lumot kechikmoqda) — hamma sahifada ko'rinadi
function MaintenanceBanner({ label }: { label: string }) {
  const config = usePublicConfig();
  const text = config?.maintenance_banner?.trim();
  if (!text) return null;
  return (
    <div role="status" className="border-t border-warning/30 bg-warning-soft px-4 py-2 text-center text-sm font-medium text-warning">
      <span className="sr-only">{label}: </span>
      {text}
    </div>
  );
}
