import type { Dictionary } from "@/i18n/dictionaries/uz";

// Saytdagi kirgan foydalanuvchi (server javobi + Firebase ma'lumoti birlashtirilgan)
export type AuthUser = {
  uid: string;
  name: string;
  email?: string;
  username?: string;
  telegram_id?: number;
  photo_url?: string;
  provider: "google.com" | "password" | "telegram" | string;
  email_verified: boolean;
  is_admin: boolean;
  synced: boolean; // server profilni tasdiqladimi (false — server javob bermadi)
};

export type AuthStatus = "loading" | "guest" | "authenticated";

// Telegram Login Widget qaytaradigan maydonlar (https://core.telegram.org/widgets/login)
export type TelegramWidgetUser = {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
};

// Xato kodlari lug'atdagi auth.errors kalitlari bilan bir xil — UI matnni lug'atdan oladi
export type AuthErrorCode = keyof Dictionary["auth"]["errors"] | "cancelled";

export class AuthError extends Error {
  code: AuthErrorCode;
  constructor(code: AuthErrorCode) {
    super(code);
    this.name = "AuthError";
    this.code = code;
  }
}

export type AuthContextValue = {
  user: AuthUser | null;
  status: AuthStatus;
  error: AuthErrorCode | null; // oxirgi fon xatosi (masalan server sinxroni)
  signInGoogle: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  registerEmail: (name: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  reloadUser: () => Promise<boolean>; // qaytaradi: pochta tasdiqlanganmi
  signInTelegram: (data: TelegramWidgetUser) => Promise<void>;
  signOut: () => Promise<void>;
  getToken: () => Promise<string | null>;
};
