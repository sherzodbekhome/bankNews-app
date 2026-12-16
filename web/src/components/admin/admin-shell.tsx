"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode, type SVGProps } from "react";
import { useAuth } from "@/lib/auth/auth-provider";
import { STORAGE } from "@/lib/config";
import { initials } from "@/lib/admin/format";
import { LoginPanel } from "@/components/auth/login-panel";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { Notice } from "@/components/ui/notice";
import { cn } from "@/lib/cn";
import { PLATFORM_COLOR_VARS } from "./platform";
import {
  IconClose,
  IconCoins,
  IconExternal,
  IconJournal,
  IconLogout,
  IconMegaphone,
  IconMenu,
  IconOverview,
  IconSend,
  IconSettings,
  IconUsers,
} from "./icons";

type NavItem = { href: string; label: string; icon: ComponentType<SVGProps<SVGSVGElement>> };

// Admin panel menyusi (docs/web-contract.md §4.2)
export const ADMIN_NAV: readonly NavItem[] = [
  { href: "/admin/", label: "Umumiy koʻrinish", icon: IconOverview },
  { href: "/admin/foydalanuvchilar/", label: "Foydalanuvchilar", icon: IconUsers },
  { href: "/admin/xabarlar/", label: "Xabar yuborish", icon: IconSend },
  { href: "/admin/kanal/", label: "Kanal postlari", icon: IconMegaphone },
  { href: "/admin/kurslar/", label: "Kurslar va mahsulotlar", icon: IconCoins },
  { href: "/admin/sozlamalar/", label: "Texnik sozlamalar", icon: IconSettings },
  { href: "/admin/jurnal/", label: "Jurnal", icon: IconJournal },
];

const THEME_LABELS = { label: "Mavzu", light: "Yorugʻ", dark: "Qorongʻi", system: "Tizim" };

// Kirish nazorati: kirmagan → kirish formasi; admin emas → "Ruxsat yo'q"; admin → panel.
// Haqiqiy himoya backendda (har admin API so'rovi tokenni tekshiradi) — bu faqat interfeys.
export function AdminShell({ children }: { children: ReactNode }) {
  const { status, user, error, signOut } = useAuth();

  if (status === "loading" || (status === "authenticated" && user && !user.synced && !error)) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Spinner className="size-8 text-primary" label="Yuklanmoqda" />
      </div>
    );
  }

  if (status !== "authenticated" || !user) {
    return (
      <div className="flex min-h-dvh items-center justify-center px-4 py-10">
        <Card className="w-full max-w-md p-6 sm:p-8">
          <p className="mb-4 text-center text-sm font-semibold uppercase tracking-wide text-muted">
            BankNews <span className="text-accent">Admin</span>
          </p>
          <LoginPanel />
        </Card>
      </div>
    );
  }

  if (!user.is_admin) {
    return (
      <div className="flex min-h-dvh items-center justify-center px-4">
        <Card className="w-full max-w-md p-6 text-center">
          <h1 className="text-xl font-bold">Ruxsat yoʻq</h1>
          <p className="mt-2 text-sm text-muted">
            <b>{user.name || user.email}</b> hisobi admin emas. Admin huquqini mavjud admin «Texnik sozlamalar → Adminlar» boʻlimida beradi.
          </p>
          {!user.synced && (
            <Notice tone="warning" className="mt-4 text-left">
              Server bilan bogʻlanib boʻlmadi — sahifani yangilab koʻring.
            </Notice>
          )}
          <Button variant="outline" className="mt-5" onClick={() => void signOut()}>
            Boshqa hisob bilan kirish
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <AdminFrame userName={user.name || user.email || "Admin"} onSignOut={() => void signOut()}>
      {children}
    </AdminFrame>
  );
}

function useIsActive() {
  const pathname = usePathname();
  return (href: string) =>
    href === "/admin/" ? pathname === "/admin" || pathname === "/admin/" : pathname.startsWith(href.replace(/\/$/, ""));
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const isActive = useIsActive();
  return (
    <ul className="flex flex-col gap-0.5">
      {ADMIN_NAV.map((item) => {
        const active = isActive(item.href);
        const Icon = item.icon;
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition",
                active ? "bg-primary-soft text-primary" : "text-muted hover:bg-surface-2 hover:text-text",
              )}
            >
              {active && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-primary" />}
              <Icon className="size-5 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Brand({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link href="/admin/" onClick={onNavigate} className="flex items-center gap-2.5 rounded-xl px-2 py-1">
      <span aria-hidden="true" className="inline-flex size-9 items-center justify-center rounded-xl bg-navy text-sm font-extrabold text-gold">
        BN
      </span>
      <span className="leading-tight">
        <span className="block text-base font-bold text-text">BankNews</span>
        <span className="block text-xs font-semibold uppercase tracking-wider text-accent">Admin panel</span>
      </span>
    </Link>
  );
}

// localStorage dagi bn_api_base (dev) — qaysi serverga ulanganini adashtirmaslik uchun ko'rsatamiz
function subscribeStorage(listener: () => void) {
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}
function readApiOverride(): string {
  try {
    return window.localStorage.getItem(STORAGE.apiBase) || "";
  } catch {
    return "";
  }
}

function AdminFrame({ userName, onSignOut, children }: { userName: string; onSignOut: () => void; children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const apiOverride = useSyncExternalStore(subscribeStorage, readApiOverride, () => "");

  return (
    <div className={cn("flex min-h-dvh", PLATFORM_COLOR_VARS)}>
      <a
        href="#main"
        className="sr-only z-[60] rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-fg focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Asosiy qismga oʻtish
      </a>
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-line bg-surface lg:flex">
        <div className="px-3 pt-4 pb-5">
          <Brand />
        </div>
        <nav aria-label="Admin menyu" className="flex-1 overflow-y-auto px-3">
          <NavLinks />
        </nav>
        <SidebarFooter userName={userName} onSignOut={onSignOut} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-line bg-surface/90 px-3 backdrop-blur sm:px-4">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Menyuni ochish"
            aria-haspopup="dialog"
            className="inline-flex size-10 items-center justify-center rounded-xl text-text hover:bg-surface-2 lg:hidden"
          >
            <IconMenu className="size-6" />
          </button>
          <span className="text-sm font-bold lg:hidden">
            BankNews <span className="text-accent">Admin</span>
          </span>
          {apiOverride && (
            <span
              title="Dev: localStorage bn_api_base"
              className="hidden max-w-64 truncate rounded-full border border-warning/40 bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning md:inline"
            >
              API: {apiOverride.replace(/^https?:\/\//, "")}
            </span>
          )}
          <div className="ml-auto flex items-center gap-1">
            <span className="hidden sm:inline-flex">
              <Link
                href="/uz/"
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-text"
              >
                Saytga oʻtish <IconExternal className="size-4" />
              </Link>
            </span>
            <ThemeToggle labels={THEME_LABELS} />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 focus:outline-none sm:px-6">
          {children}
        </main>
      </div>

      <MobileNav open={menuOpen} onClose={() => setMenuOpen(false)} userName={userName} onSignOut={onSignOut} />
    </div>
  );
}

function SidebarFooter({ userName, onSignOut }: { userName: string; onSignOut: () => void }) {
  return (
    <div className="flex items-center gap-3 border-t border-line p-3">
      <span
        aria-hidden="true"
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary"
      >
        {initials(userName)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-text">{userName}</span>
        <span className="block text-xs text-muted">Administrator</span>
      </span>
      <button
        type="button"
        onClick={onSignOut}
        aria-label="Chiqish"
        title="Chiqish"
        className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-danger"
      >
        <IconLogout className="size-5" />
      </button>
    </div>
  );
}

// Kichik ekranda chapdan chiqadigan menyu (native <dialog>: fokus ichida qoladi, Escape yopadi)
function MobileNav({
  open,
  onClose,
  userName,
  onSignOut,
}: {
  open: boolean;
  onClose: () => void;
  userName: string;
  onSignOut: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label="Admin menyu"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="m-0 h-dvh max-h-dvh w-72 max-w-[85vw] border-r border-line bg-surface p-0 text-text shadow-2xl backdrop:bg-black/50 open:flex open:flex-col"
    >
      <div className="flex items-center justify-between px-3 pt-3 pb-4">
        <Brand onNavigate={onClose} />
        <button type="button" onClick={onClose} aria-label="Menyuni yopish" className="rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text">
          <IconClose className="size-5" />
        </button>
      </div>
      <nav aria-label="Admin menyu (mobil)" className="flex-1 overflow-y-auto px-3">
        <NavLinks onNavigate={onClose} />
        <Link
          href="/uz/"
          className="mt-2 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-text"
        >
          <IconExternal className="size-5" /> Saytga oʻtish
        </Link>
      </nav>
      <SidebarFooter userName={userName} onSignOut={onSignOut} />
    </dialog>
  );
}
