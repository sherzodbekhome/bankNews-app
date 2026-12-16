"use client";

import { apiFetch } from "./api";
import { STORAGE } from "./config";

// Admin paneldagi "nechta odam kirmoqda" statistikasi uchun anonim ping (docs/web-contract.md §1).
// IP yoki shaxsiy ma'lumot yuborilmaydi: faqat tasodifiy qurilma ID, yo'l, til va qurilma turi.
// Kirgan foydalanuvchini server Bearer tokendan o'zi aniqlaydi.

// crypto.randomUUID faqat HTTPS/localhost da bor — oddiy http (masalan LAN IP orqali sinov) da
// getRandomValues dan UUID v4 yig'amiz, aks holda ping TypeError bilan yiqiladi
function randomId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function visitorId(): string {
  try {
    let id = window.localStorage.getItem(STORAGE.visitorId);
    if (!id) {
      id = randomId();
      window.localStorage.setItem(STORAGE.visitorId, id);
    }
    return id;
  } catch {
    // localStorage yopiq — sessiya davomida bitta ID
    const w = window as unknown as { __bnVid?: string };
    w.__bnVid ||= randomId();
    return w.__bnVid;
  }
}

function deviceType(): "mobile" | "desktop" {
  return window.matchMedia("(max-width: 768px), (pointer: coarse)").matches ? "mobile" : "desktop";
}

let lastSent = 0;
let lastPath = "";

export function trackVisit(path: string, lang: string): void {
  if (typeof window === "undefined") return;
  const now = Date.now();
  // Bir yo'l uchun 30 s ichida qayta yubormaymiz (server ham dedupe qiladi)
  if (path === lastPath && now - lastSent < 30_000) return;
  lastSent = now;
  lastPath = path;
  apiFetch("/api/track", {
    method: "POST",
    timeoutMs: 15000,
    body: { visitor_id: visitorId(), platform: "web", path: path.slice(0, 200), lang, device: deviceType() },
  }).catch(() => {
    // Statistika ishlamasa ham foydalanuvchiga hech narsa ko'rsatilmaydi
  });
}
