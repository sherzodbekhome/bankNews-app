import { Inter } from "next/font/google";

// Inter: lotin (oʻ, gʻ, ʼ belgilari bilan) va kirill (rus tili) — build paytida yuklab olinib o'zimizda saqlanadi
export const inter = Inter({
  subsets: ["latin", "latin-ext", "cyrillic"],
  display: "swap",
  variable: "--font-inter",
});
