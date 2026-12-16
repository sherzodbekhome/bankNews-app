"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-provider";
import { useLang } from "@/i18n/i18n-provider";
import { LoginPanel } from "@/components/auth/login-panel";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";

// Kirgan foydalanuvchi kabinetga o'tkaziladi; pochta+parol bilan yangi ro'yxatdan o'tgan ham
// kabinetda "pochtani tasdiqlang" eslatmasini ko'radi.
export function LoginPage() {
  const { status } = useAuth();
  const lang = useLang();
  const router = useRouter();

  useEffect(() => {
    if (status === "authenticated") router.replace(`/${lang}/kabinet/`);
  }, [status, lang, router]);

  return (
    <div className="mx-auto flex max-w-md flex-col px-4 py-10 sm:py-16">
      <Card className="p-6 sm:p-8">
        {status === "loading" ? (
          <div className="flex justify-center py-16">
            <Spinner className="size-7 text-primary" />
          </div>
        ) : (
          <LoginPanel />
        )}
      </Card>
    </div>
  );
}
