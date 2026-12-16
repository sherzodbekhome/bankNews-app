import type { Metadata } from "next";
import { RatesScreen } from "@/components/admin/rates/rates-screen";

export const metadata: Metadata = { title: "Kurslar va mahsulotlar" };

export default function RatesPage() {
  return <RatesScreen />;
}
