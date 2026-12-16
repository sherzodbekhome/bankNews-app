"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { STORAGE } from "@/lib/config";
import { cn } from "@/lib/cn";

export type ThemePreference = "light" | "dark" | "system";

const ORDER: ThemePreference[] = ["light", "dark", "system"];

// Tanlov localStorage'da yashaydi; bir nechta tugma (sayt sarlavhasi, admin) bir-biridan xabardor bo'lishi uchun kichik "store"
const listeners = new Set<() => void>();

let memoryPreference: ThemePreference = "system"; // localStorage yopiq bo'lsa

function readPreference(): ThemePreference {
  try {
    const value = window.localStorage.getItem(STORAGE.theme);
    return value === "light" || value === "dark" ? value : value === "system" ? "system" : memoryPreference;
  } catch {
    return memoryPreference;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener); // boshqa tabda o'zgarsa
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function apply(preference: ThemePreference) {
  const dark = preference === "dark" || (preference === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
}

export function useTheme() {
  // Serverda (statik HTML) har doim "system" — haqiqiy qiymat brauzerda o'qiladi
  const preference = useSyncExternalStore(subscribe, readPreference, () => "system" as const);

  // "Tizim" tanlanganda telefon/kompyuter mavzusi o'zgarsa sayt ham ergashadi
  useEffect(() => {
    if (preference !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => apply("system");
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, [preference]);

  const change = useCallback((next: ThemePreference) => {
    memoryPreference = next;
    try {
      window.localStorage.setItem(STORAGE.theme, next);
    } catch {
      // saqlanmasa ham joriy sahifada ishlaydi
    }
    apply(next);
    listeners.forEach((listener) => listener());
  }, []);

  return { preference, change };
}

// Bitta tugma: bosilganda Yorug' → Qorong'i → Tizim aylanadi
export function ThemeToggle({
  labels,
  className,
}: {
  labels: { label: string; light: string; dark: string; system: string };
  className?: string;
}) {
  const { preference, change } = useTheme();
  const next = ORDER[(ORDER.indexOf(preference) + 1) % ORDER.length];
  const current = labels[preference];
  return (
    <button
      type="button"
      onClick={() => change(next)}
      aria-label={`${labels.label}: ${current}`}
      title={`${labels.label}: ${current}`}
      className={cn("inline-flex size-10 items-center justify-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-text", className)}
    >
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        {preference === "light" && (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        )}
        {preference === "dark" && <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />}
        {preference === "system" && (
          <>
            <rect x="3" y="4" width="18" height="12" rx="2" />
            <path d="M8 20h8M12 16v4" />
          </>
        )}
      </svg>
    </button>
  );
}
