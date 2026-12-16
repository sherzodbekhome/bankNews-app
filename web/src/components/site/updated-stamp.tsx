"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { formatStamp, relativeTime } from "@/lib/rates/dates";
import { cn } from "@/lib/cn";

// "Yangilandi: 15.12.2026, 01:11 (4 soat oldin)". Nisbiy vaqt faqat brauzerda qo'shiladi —
// statik HTML build vaqtida yaratiladi, u yerda "hozir" boshqacha bo'ladi.
export function UpdatedStamp({
  iso,
  label,
  inverse = false,
  className,
}: {
  iso: string | null | undefined;
  label?: string;
  inverse?: boolean; // to'q (navy) fon ustida
  className?: string;
}) {
  const { dict } = useI18n();
  const [relative, setRelative] = useState("");
  useEffect(() => {
    if (!iso) return;
    const update = () => setRelative(relativeTime(iso, Date.now(), dict.rates));
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, [iso, dict]);
  if (!iso) return null;
  return (
    <p className={cn("text-sm", inverse ? "text-white/80" : "text-muted", className)}>
      {label ?? dict.rates.updatedAt}:{" "}
      <time dateTime={iso} className={cn("num font-medium", inverse ? "text-white" : "text-text")}>
        {formatStamp(iso)}
      </time>
      {relative && <span> ({relative})</span>}
    </p>
  );
}
