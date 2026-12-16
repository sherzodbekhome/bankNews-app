"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { usePublicConfig } from "@/lib/public-config";
import { CURRENCIES } from "@/lib/config";
import { telegramUrl } from "@/lib/rates/telegram";

function FooterColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="text-sm font-semibold text-text">{title}</h2>
      <ul className="mt-3 flex flex-col gap-2">{children}</ul>
    </div>
  );
}

function FooterLink({ href, children, external = false }: { href: string; children: ReactNode; external?: boolean }) {
  const className = "text-muted hover:text-text hover:underline";
  return (
    <li>
      {external ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
          {children}
        </a>
      ) : (
        <Link href={href} className={className}>
          {children}
        </Link>
      )}
    </li>
  );
}

// Pastki qism: valyuta sahifalariga ichki havolalar (qidiruv tizimlari ham ularni topadi), xizmatlar, ma'lumot
export function SiteFooter() {
  const { dict, lang } = useI18n();
  const config = usePublicConfig();
  const year = new Date().getFullYear();
  const botUrl = config?.bot_username ? telegramUrl(config.bot_username) : "";
  // Kanal havolasi admin paneldan keladi: faqat https://t.me/... yoki http(s) havola bo'lishi uchun telegramUrl dan o'tkaziladi —
  // aks holda "javascript:..." qiymati footerdagi havolaga aylanib, bosilganda skript ishga tushardi
  const channelUrl = config?.channel_url ? telegramUrl(config.channel_url) : "";

  return (
    <footer className="mt-16 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 text-sm sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
        <div>
          <p className="flex items-center gap-2 text-base font-bold text-text">
            <span className="flex size-7 items-center justify-center rounded-lg bg-[#102a4c] text-xs text-[#d4a843]" aria-hidden="true">
              BN
            </span>
            {dict.meta.siteName}
          </p>
          <p className="mt-3 max-w-sm text-muted">{dict.footer.disclaimer}</p>
        </div>
        <FooterColumn title={dict.site.currencies}>
          {CURRENCIES.slice(0, 6).map((code) => (
            <FooterLink key={code} href={`/${lang}/valyuta/${code.toLowerCase()}/`}>
              {dict.currencyRate[code]}
            </FooterLink>
          ))}
        </FooterColumn>
        <FooterColumn title={dict.site.services}>
          <FooterLink href={`/${lang}/banklar/`}>{dict.nav.banks}</FooterLink>
          <FooterLink href={`/${lang}/kalkulyator/`}>{dict.nav.calculator}</FooterLink>
          <FooterLink href={`/${lang}/kripto/`}>{dict.nav.crypto}</FooterLink>
          <FooterLink href={`/${lang}/metallar/`}>{dict.nav.metals}</FooterLink>
          <FooterLink href={`/${lang}/tahlil/`}>{dict.nav.analysis}</FooterLink>
        </FooterColumn>
        <FooterColumn title={dict.site.info}>
          <FooterLink href={`/${lang}/haqida/`}>{dict.footer.about}</FooterLink>
          <FooterLink href={`/${lang}/maxfiylik/`}>{dict.footer.privacy}</FooterLink>
          {botUrl && (
            <FooterLink href={botUrl} external>
              {dict.footer.telegramBot}
            </FooterLink>
          )}
          {channelUrl && (
            <FooterLink href={channelUrl} external>
              {dict.footer.telegramChannel}
            </FooterLink>
          )}
        </FooterColumn>
      </div>
      <div className="border-t border-line px-4 py-4 text-center text-xs text-muted">
        {/* Statik HTML build yilida yaratiladi; yangi yilda brauzer boshqa yil chiqarsa hydration xatosi bo'lmasin */}
        © <span suppressHydrationWarning>{year}</span> {dict.meta.siteName}. {dict.footer.rights}
      </div>
    </footer>
  );
}
