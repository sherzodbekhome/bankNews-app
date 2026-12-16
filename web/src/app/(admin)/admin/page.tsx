import type { Metadata } from "next";
import { OverviewScreen } from "@/components/admin/overview/overview-screen";

// Layout'dagi title.template shu papkadagi sahifaga qo'llanmaydi (faqat ichki bo'limlarga) — shuning uchun to'liq nom
export const metadata: Metadata = { title: { absolute: "Umumiy koʻrinish — BankNews Admin" } };

// Statik eksport: sahifa qobig'i build vaqtida, ma'lumot brauzerda (admin token bilan) yuklanadi
export default function AdminHomePage() {
  return <OverviewScreen />;
}
