"use client";

import { useI18n } from "@/i18n/i18n-provider";
import { usePublicConfig } from "@/lib/public-config";
import { telegramUrl } from "@/lib/rates/telegram";
import { Skeleton } from "@/components/ui/skeleton";

// Aloqa ma'lumotlari admin paneldagi "Texnik sozlamalar"dan keladi (public-config)
export function AboutContacts() {
  const { dict } = useI18n();
  const t = dict.aboutPage;
  const config = usePublicConfig();

  if (!config) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-5 w-40" />
      </div>
    );
  }

  const links = [
    config.support_telegram && { label: t.contactTelegram, value: config.support_telegram, href: telegramUrl(config.support_telegram) },
    config.support_email && { label: t.contactEmail, value: config.support_email, href: `mailto:${config.support_email}` },
    config.bot_username && { label: t.contactBot, value: `@${config.bot_username.replace(/^@/, "")}`, href: telegramUrl(config.bot_username) },
    config.channel_url && { label: t.contactChannel, value: config.channel_url.replace(/^https?:\/\//i, ""), href: telegramUrl(config.channel_url) },
  ].filter((item): item is { label: string; value: string; href: string } => Boolean(item));

  if (!links.length) return <p className="text-sm text-muted">{t.contactsEmpty}</p>;

  return (
    <dl className="divide-y divide-line text-sm">
      {links.map((link) => (
        <div key={link.label} className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <dt className="text-muted">{link.label}</dt>
          <dd className="min-w-0">
            <a
              href={link.href}
              target={link.href.startsWith("mailto:") ? undefined : "_blank"}
              rel="noopener noreferrer"
              className="font-semibold break-all text-primary hover:underline"
            >
              {link.value}
            </a>
          </dd>
        </div>
      ))}
    </dl>
  );
}
