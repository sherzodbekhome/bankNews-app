import type { AdminUser } from "@/lib/admin/types";

// Foydalanuvchi jadvali va drawer uchun umumiy yorliqlar
export const PROVIDER_LABEL: Record<string, string> = {
  telegram: "Telegram",
  "google.com": "Google",
  password: "Pochta + parol",
};

// Ism ostidagi ikkinchi qator: eng tanish identifikator
export function secondaryLine(user: Pick<AdminUser, "username" | "email" | "telegram_id" | "uid">): string {
  if (user.username) return `@${user.username}`;
  if (user.email) return user.email;
  if (user.telegram_id) return `Telegram ID ${user.telegram_id}`;
  return user.uid;
}
