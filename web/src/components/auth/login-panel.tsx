"use client";

import { useState, type FormEvent } from "react";
import { useAuth } from "@/lib/auth/auth-provider";
import { usePublicConfig } from "@/lib/public-config";
import { useI18n } from "@/i18n/i18n-provider";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { TelegramLoginButton } from "./telegram-login-button";
import { authErrorText, errorCodeOf } from "./auth-error-text";
import type { TelegramWidgetUser } from "@/lib/auth/types";

type Mode = "login" | "register" | "reset";
type FieldErrors = Partial<Record<"name" | "email" | "password", string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_PASSWORD = 8;

// Kirish oynasi: Google, Telegram va pochta+parol (kirish / ro'yxatdan o'tish / parolni tiklash).
// Sayt (/kirish) va admin panel bir xil komponentdan foydalanadi.
export function LoginPanel({ onSuccess, showTitle = true }: { onSuccess?: () => void; showTitle?: boolean }) {
  const { dict, lang } = useI18n();
  const t = dict.auth;
  const auth = useAuth();
  const config = usePublicConfig();
  const toast = useToast();

  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState<"" | "google" | "telegram" | "email">("");

  const fail = (caught: unknown) => setFormError(authErrorText(t, errorCodeOf(caught)));

  const switchMode = (next: Mode) => {
    setMode(next);
    setFieldErrors({});
    setFormError("");
    setInfo("");
  };

  const validate = (): FieldErrors => {
    const errors: FieldErrors = {};
    const cleanEmail = email.trim();
    if (mode === "register" && !name.trim()) errors.name = t.errors.needName;
    if (!cleanEmail) errors.email = t.errors.needEmail;
    else if (!EMAIL_RE.test(cleanEmail)) errors.email = t.errors.badEmail;
    if (mode !== "reset") {
      if (!password) errors.password = t.errors.needPassword;
      else if (mode === "register" && password.length < MIN_PASSWORD) errors.password = t.errors.shortPassword;
    }
    return errors;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError("");
    setInfo("");
    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy("email");
    try {
      if (mode === "reset") {
        await auth.resetPassword(email.trim());
        setInfo(t.resetSent);
        return;
      }
      if (mode === "register") {
        await auth.registerEmail(name.trim(), email.trim(), password);
        toast(t.registered, "success");
      } else {
        await auth.signInEmail(email.trim(), password);
        toast(t.loggedIn, "success");
      }
      onSuccess?.();
    } catch (caught) {
      fail(caught);
    } finally {
      setBusy("");
    }
  };

  const google = async () => {
    setFormError("");
    setBusy("google");
    try {
      await auth.signInGoogle();
      toast(t.loggedIn, "success");
      onSuccess?.();
    } catch (caught) {
      fail(caught);
    } finally {
      setBusy("");
    }
  };

  const telegram = async (data: TelegramWidgetUser) => {
    setFormError("");
    setBusy("telegram");
    try {
      await auth.signInTelegram(data);
      toast(t.loggedIn, "success");
      onSuccess?.();
    } catch (caught) {
      fail(caught);
    } finally {
      setBusy("");
    }
  };

  const disabled = busy !== "";

  return (
    <div className="flex flex-col gap-5">
      {showTitle && (
        <div className="text-center">
          <h1 className="text-2xl font-bold text-text">{t.title}</h1>
          <p className="mt-1.5 text-sm text-muted">{t.subtitle}</p>
        </div>
      )}

      {auth.error === "blocked" && <Notice tone="danger">{t.errors.blocked}</Notice>}

      <div className="flex flex-col gap-3">
        <Button variant="outline" size="lg" onClick={google} loading={busy === "google"} disabled={disabled}>
          <GoogleIcon />
          {t.google}
        </Button>
        {config?.bot_username ? (
          <TelegramLoginButton botUsername={config.bot_username} lang={lang} onAuth={telegram} />
        ) : null}
      </div>

      <div className="flex items-center gap-3 text-xs font-medium text-muted" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        {t.or}
        <span className="h-px flex-1 bg-line" />
      </div>

      {mode !== "reset" && (
        <Segmented
          label={t.title}
          value={mode}
          onChange={switchMode}
          className="w-full [&>button]:flex-1"
          options={[
            { value: "login", label: t.tabLogin },
            { value: "register", label: t.tabRegister },
          ]}
        />
      )}

      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        {mode === "register" && (
          <Field label={t.name} error={fieldErrors.name}>
            {(props) => (
              <Input {...props} name="fullName" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
            )}
          </Field>
        )}
        <Field label={t.email} error={fieldErrors.email}>
          {(props) => (
            <Input
              {...props}
              type="email"
              name="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={160}
            />
          )}
        </Field>
        {mode !== "reset" && (
          <Field label={t.password} hint={mode === "register" ? t.passwordHint : undefined} error={fieldErrors.password}>
            {(props) => (
              <div className="relative">
                <Input
                  {...props}
                  type={showPassword ? "text" : "password"}
                  name="password"
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-12"
                  maxLength={128}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={t.showPassword}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-muted hover:text-text"
                >
                  <EyeIcon open={showPassword} />
                </button>
              </div>
            )}
          </Field>
        )}

        {formError && <Notice tone="danger">{formError}</Notice>}
        {info && <Notice tone="success">{info}</Notice>}

        <Button type="submit" size="lg" loading={busy === "email"} disabled={disabled}>
          {mode === "register" ? t.submitRegister : mode === "reset" ? t.forgot.replace(/\?$/, "") : t.submitLogin}
        </Button>

        <div className="flex justify-center text-sm">
          {mode === "login" && (
            <button type="button" onClick={() => switchMode("reset")} className="font-semibold text-primary hover:underline">
              {t.forgot}
            </button>
          )}
          {mode === "reset" && (
            <button type="button" onClick={() => switchMode("login")} className="font-semibold text-primary hover:underline">
              ← {dict.common.back}
            </button>
          )}
        </div>
      </form>

      <p className="text-center text-xs text-muted">{t.privacyNote}</p>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
    </svg>
  );
}

function EyeIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {!open && <path d="M4 4l16 16" strokeLinecap="round" />}
    </svg>
  );
}
