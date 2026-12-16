// Butun sayt uchun sozlamalar. Deploy paytida NEXT_PUBLIC_* muhit o'zgaruvchilari bilan almashtiriladi.

// Backend (aiohttp, Render). Dev'da localStorage "bn_api_base" bilan almashtirish mumkin (lib/api.ts).
export const API_BASE_DEFAULT = process.env.NEXT_PUBLIC_API_BASE || "https://banknews-bot.onrender.com";

// Sayt kichik papkada joylashsa (masalan GitHub Pages: /bankNews-app) — o'z domenida bo'sh
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";

// Kanonik URL va sitemap uchun. O'z domeni olingach deploy'da NEXT_PUBLIC_SITE_URL qo'yiladi.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3300").replace(/\/$/, "");

// Kurslar fayli: GitHub Action kuniga 3 marta yangilaydi. Brauzer eng yangisini shu yerdan oladi.
export const BANKS_DATA_URL =
  "https://raw.githubusercontent.com/sherzodbekhome/bankNews-app/main/backend/banks_data.json";

// Firebase veb konfiguratsiyasi ochiq ma'lumot (sir emas) — mobil ilovadagi bilan bir xil loyiha
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBPJqOEn-pYj0sWBF5izo-BY00X6eJlNNo",
  authDomain: "banknews-c4bca.firebaseapp.com",
  projectId: "banknews-c4bca",
  storageBucket: "banknews-c4bca.firebasestorage.app",
  messagingSenderId: "705101581122",
  appId: "1:705101581122:web:e2b9405fbfc4182e5756db",
};

// Kuzatiladigan valyutalar (backend ALERT_CURRENCIES bilan bir xil)
export const CURRENCIES = ["USD", "EUR", "RUB", "GBP", "CNY", "KZT", "TRY", "JPY", "CHF"] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

// localStorage kalitlari — bir joyda, mobil ilova kalitlari bilan to'qnashmasin ("bn_web_" prefiksi)
export const STORAGE = {
  apiBase: "bn_api_base",
  tgToken: "bn_web_tg_token",
  firebaseSigned: "bn_web_fb",
  theme: "bn_web_theme",
  visitorId: "bn_vid",
  favorites: "bn_web_favorites",
} as const;
