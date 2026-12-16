"use client";

import { useState } from "react";
import { useAuth } from "@/lib/auth/auth-provider";
import { useI18n } from "@/i18n/i18n-provider";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { authErrorText, errorCodeOf } from "./auth-error-text";

// Pochta+parol bilan ro'yxatdan o'tgan, lekin hali tasdiqlamagan foydalanuvchiga eslatma
export function EmailVerifyNotice({ className }: { className?: string }) {
  const { dict } = useI18n();
  const t = dict.auth;
  const { user, resendVerification, reloadUser } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState<"" | "resend" | "check">("");

  if (!user || user.provider !== "password" || user.email_verified) return null;

  const resend = async () => {
    setBusy("resend");
    try {
      await resendVerification();
      toast(t.verifyResent, "success");
    } catch (caught) {
      toast(authErrorText(t, errorCodeOf(caught)), "danger");
    } finally {
      setBusy("");
    }
  };

  const check = async () => {
    setBusy("check");
    try {
      const verified = await reloadUser();
      toast(verified ? t.verifyDone : t.verifyNotYet, verified ? "success" : "info");
    } catch (caught) {
      toast(authErrorText(t, errorCodeOf(caught)), "danger");
    } finally {
      setBusy("");
    }
  };

  return (
    <Notice tone="warning" title={t.verifyTitle} className={className}>
      <p>
        <b className="break-all">{user.email}</b> {t.verifyBody}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={check} loading={busy === "check"} disabled={busy !== ""}>
          {t.verifyCheck}
        </Button>
        <Button size="sm" variant="outline" onClick={resend} loading={busy === "resend"} disabled={busy !== ""}>
          {t.verifyResend}
        </Button>
      </div>
    </Notice>
  );
}
