"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { fill } from "@/i18n/fill";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth/auth-provider";
import type { AuthUser } from "@/lib/auth/types";
import { CURRENCIES } from "@/lib/config";
import { usePublicConfig } from "@/lib/public-config";
import { useFavorites } from "@/lib/rates/favorites";
import { EmailVerifyNotice } from "@/components/auth/email-verify-notice";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { AlertsPanel, type Alert, type AlertsState, type AlertsUpdate } from "./alerts-panel";
import { PortfolioPanel } from "./portfolio-panel";

function providerLabel(provider: AuthUser["provider"], t: { providerGoogle: string; providerPassword: string; providerTelegram: string }) {
  if (provider === "google.com") return t.providerGoogle;
  if (provider === "password") return t.providerPassword;
  if (provider === "telegram") return t.providerTelegram;
  return provider;
}

function ProfileCard({ user }: { user: AuthUser }) {
  const { dict, lang } = useI18n();
  const t = dict.cabinet;
  const { signOut } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const leave = async () => {
    setBusy(true);
    try {
      await signOut();
      toast(t.signedOut, "info");
      router.replace(`/${lang}/`);
    } finally {
      setBusy(false);
    }
  };

  const rows: [string, string | undefined][] = [
    [t.provider, providerLabel(user.provider, t)],
    [t.email, user.email],
    [t.telegramId, user.telegram_id ? String(user.telegram_id) : undefined],
  ];

  return (
    <Card>
      <CardHeader title={t.profile} />
      <CardBody className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          {user.photo_url ? (
            // Google/Telegram avatari tashqi manzilda — next/image statik eksportda optimizatsiya qilmaydi
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.photo_url} alt="" width={44} height={44} className="size-11 rounded-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <span aria-hidden="true" className="grid size-11 place-items-center rounded-full bg-primary-soft text-lg font-bold text-primary">
              {(user.name || "?").slice(0, 1).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate font-semibold text-text">{user.name}</p>
            {user.username && <p className="truncate text-sm text-muted">@{user.username}</p>}
          </div>
        </div>
        <dl className="divide-y divide-line text-sm">
          {rows
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-3 py-2">
                <dt className="text-muted">{label}</dt>
                <dd className="min-w-0 truncate font-medium text-text">{value}</dd>
              </div>
            ))}
        </dl>
        <div className="flex flex-wrap gap-2">
          {user.is_admin && (
            <Link href="/admin/" className={buttonClasses("outline", "sm")}>
              {t.admin}
            </Link>
          )}
          <Button size="sm" variant="secondary" onClick={leave} loading={busy}>
            {t.signOut}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

function TelegramCard({ linked }: { linked: boolean | null }) {
  const { dict } = useI18n();
  const t = dict.cabinet;
  const config = usePublicConfig();
  const bot = config?.bot_username?.replace(/^@/, "");
  return (
    <Card>
      <CardHeader title={t.telegramTitle} />
      <CardBody className="flex flex-col gap-3">
        {linked === null ? (
          <Skeleton className="h-12" />
        ) : (
          <Notice tone={linked ? "success" : "info"}>{linked ? t.telegramLinked : t.telegramNotLinked}</Notice>
        )}
        {bot && (
          <a href={`https://t.me/${bot}`} target="_blank" rel="noopener noreferrer" className={buttonClasses("outline", "sm", "self-start")}>
            {t.openBot}
          </a>
        )}
      </CardBody>
    </Card>
  );
}

function FavoritesCard() {
  const { dict } = useI18n();
  const t = dict.cabinet;
  const { favorites, toggle } = useFavorites();
  return (
    <Card>
      <CardHeader title={t.favoritesTitle} description={t.favoritesDesc} />
      <CardBody>
        <ul className="flex flex-wrap gap-2">
          {CURRENCIES.map((code) => {
            const on = favorites.includes(code);
            return (
              <li key={code}>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={fill(on ? dict.rates.removeFavorite : dict.rates.addFavorite, { code })}
                  onClick={() => toggle(code)}
                  className={cn(
                    "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition",
                    on ? "border-accent/40 bg-accent-soft text-accent" : "border-line bg-surface text-muted hover:text-text",
                  )}
                >
                  <span aria-hidden="true">{on ? "★" : "☆"}</span>
                  {code}
                </button>
              </li>
            );
          })}
        </ul>
      </CardBody>
    </Card>
  );
}

// Ogohlantirishlar ro'yxati bilan birga server "telegram_linked" ni ham qaytaradi — ikkala blok bitta so'rovdan
function useAlerts() {
  const [state, setState] = useState<AlertsState>({ status: "loading", alerts: [] });
  const [linked, setLinked] = useState<boolean | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    apiFetch<{ alerts?: Alert[]; telegram_linked?: boolean }>("/api/user/alerts")
      .then((data) => {
        if (!alive) return;
        setState({ status: "ready", alerts: Array.isArray(data.alerts) ? data.alerts : [] });
        setLinked(Boolean(data.telegram_linked));
      })
      .catch(() => {
        if (!alive) return;
        setState({ status: "error", alerts: [] });
        setLinked(false);
      });
    return () => {
      alive = false;
    };
  }, [attempt]);
  return {
    state,
    linked,
    setAlerts: ((update) => setState((current) => ({ status: "ready", alerts: update(current.alerts) }))) satisfies AlertsUpdate,
    retry: () => {
      setState({ status: "loading", alerts: [] });
      setAttempt((n) => n + 1);
    },
  };
}

function SignedIn({ user }: { user: AuthUser }) {
  const { dict } = useI18n();
  const alerts = useAlerts();
  return (
    <div className="flex flex-col gap-6">
      <EmailVerifyNotice />
      {!user.synced && <Notice tone="warning">{dict.cabinet.offline}</Notice>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <AlertsPanel state={alerts.state} onChange={alerts.setAlerts} onRetry={alerts.retry} />
          <PortfolioPanel />
        </div>
        <div className="flex flex-col gap-6">
          <ProfileCard user={user} />
          <TelegramCard linked={alerts.linked} />
          <FavoritesCard />
        </div>
      </div>
    </div>
  );
}

// Kabinet faqat brauzerda: statik HTML da hech kimning ma'lumoti bo'lmaydi
export function CabinetView() {
  const { dict, lang } = useI18n();
  const t = dict.cabinet;
  const { user, status } = useAuth();

  if (status === "loading") {
    return (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]" aria-busy="true">
        <span className="sr-only">{dict.common.loading}</span>
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (status === "guest" || !user) {
    return (
      <div className="flex flex-col gap-6">
        <Card className="mx-auto w-full max-w-lg">
          <CardBody>
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <h2 className="text-xl font-bold text-text">{t.guestTitle}</h2>
              <p className="max-w-sm text-sm text-muted">{t.guestText}</p>
              <Link href={`/${lang}/kirish/`} className={buttonClasses("primary", "lg", "mt-2")}>
                {dict.nav.login}
              </Link>
            </div>
          </CardBody>
        </Card>
        <div className="mx-auto w-full max-w-lg">
          <FavoritesCard />
        </div>
      </div>
    );
  }

  return <SignedIn user={user} />;
}
