"use client";

import type { ReactNode } from "react";
import { I18nProvider } from "@/i18n/i18n-provider";
import type { Lang } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries/uz";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { ToastProvider } from "@/components/ui/toast";

// Sayt va admin panel uchun umumiy kontekstlar: til, bildirishnomalar, kirish
export function Providers({ lang, dict, children }: { lang: Lang; dict: Dictionary; children: ReactNode }) {
  return (
    <I18nProvider lang={lang} dict={dict}>
      <ToastProvider>
        <AuthProvider>{children}</AuthProvider>
      </ToastProvider>
    </I18nProvider>
  );
}
