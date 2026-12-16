"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { trackVisit } from "@/lib/analytics";

const HEARTBEAT_MS = 60_000;

// Har sahifa ochilganda va sahifa ochiq turganda har 60 s da "tirikman" signali —
// admin paneldagi "hozir onlayn" soni shundan hisoblanadi. Faqat saytda, admin panelda emas.
export function AnalyticsTracker({ lang }: { lang: string }) {
  const pathname = usePathname();

  useEffect(() => {
    trackVisit(pathname, lang);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") trackVisit(pathname, lang);
    }, HEARTBEAT_MS);
    return () => window.clearInterval(timer);
  }, [pathname, lang]);

  return null;
}
