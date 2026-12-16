import { ApiError } from "@/lib/api";
import { AuthError, type AuthErrorCode } from "./types";

// Firebase xato kodlari → lug'at kalitlari. Firebase'ning inglizcha matni foydalanuvchiga ko'rsatilmaydi.
const FIREBASE_CODES: Record<string, AuthErrorCode> = {
  "auth/email-already-in-use": "emailInUse",
  "auth/credential-already-in-use": "emailInUse",
  "auth/invalid-email": "badEmail",
  "auth/missing-email": "needEmail",
  "auth/missing-password": "needPassword",
  "auth/wrong-password": "wrongCredentials",
  "auth/user-not-found": "wrongCredentials",
  "auth/invalid-credential": "wrongCredentials",
  "auth/invalid-login-credentials": "wrongCredentials",
  "auth/weak-password": "weakPassword",
  "auth/password-does-not-meet-requirements": "weakPassword",
  "auth/too-many-requests": "tooMany",
  "auth/network-request-failed": "network",
  "auth/operation-not-allowed": "notEnabled",
  "auth/admin-restricted-operation": "notEnabled",
  "auth/unauthorized-domain": "notEnabled",
  "auth/popup-blocked": "popupBlocked",
  "auth/popup-closed-by-user": "cancelled",
  "auth/cancelled-popup-request": "cancelled",
  "auth/user-disabled": "blocked",
};

export function toAuthError(error: unknown): AuthError {
  if (error instanceof AuthError) return error;
  if (error instanceof ApiError) {
    if (error.code === "blocked") return new AuthError("blocked");
    if (error.code === "network" || error.code === "timeout" || error.status >= 500) return new AuthError("server");
    return new AuthError("generic");
  }
  const code = typeof error === "object" && error && "code" in error ? String((error as { code: unknown }).code) : "";
  return new AuthError(FIREBASE_CODES[code] ?? "generic");
}
