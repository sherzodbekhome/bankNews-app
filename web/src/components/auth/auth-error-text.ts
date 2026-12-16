import type { Dictionary } from "@/i18n/dictionaries/uz";
import type { AuthErrorCode } from "@/lib/auth/types";

// Xato kodini foydalanuvchi tilidagi matnga aylantiradi. "cancelled" — foydalanuvchi o'zi yopdi, matn kerak emas.
export function authErrorText(dict: Dictionary["auth"], code: AuthErrorCode | null | undefined): string {
  if (!code || code === "cancelled") return "";
  return dict.errors[code] || dict.errors.generic;
}

export function errorCodeOf(caught: unknown): AuthErrorCode {
  const code = (caught as { code?: unknown })?.code;
  return typeof code === "string" ? (code as AuthErrorCode) : "generic";
}
