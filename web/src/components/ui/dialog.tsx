"use client";

import { useEffect, useId, useRef, type ReactNode, type SyntheticEvent } from "react";
import { cn } from "@/lib/cn";

// Native <dialog>: fokus qamoqqa olinadi, Escape yopadi, fon bloklanadi — brauzerning o'zi qiladi.
// side="right" — admin paneldagi drawer (masalan foydalanuvchi tafsiloti).
export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  side = "center",
  closeLabel = "Yopish",
  className,
}: {
  open: boolean;
  // event — faqat brauzer oynani o'zi yopganda ("close": Escape); X/fon bosilganda undefined
  onClose: (event?: SyntheticEvent) => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  side?: "center" | "right";
  closeLabel?: string;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      // Ekran o'quvchi oynani sarlavhasi bilan e'lon qilsin (nomsiz "dialog" emas)
      aria-labelledby={titleId}
      onClose={(e) => {
        // Ichki (ichma-ich) dialog yopilganda "close" hodisasi React'da yuqoriga ko'tariladi —
        // faqat shu dialogning o'zi yopilganda reaksiya qilamiz. Hodisa uzatiladi: brauzer oynani
        // allaqachon yopgan (Escape) — chaqiruvchi holatni albatta moslashi kerak.
        if (e.target === e.currentTarget) onClose(e);
      }}
      onClick={(e) => {
        // Fon (backdrop) bosilsa yopiladi
        if (e.target === ref.current) onClose();
      }}
      className={cn(
        "bg-surface text-text shadow-2xl backdrop:bg-black/50 open:flex open:flex-col",
        side === "right"
          ? "ml-auto mr-0 h-dvh max-h-dvh w-full max-w-xl m-0 border-l border-line"
          : "m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-line",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4">
        <h2 id={titleId} className="text-lg font-bold">
          {title}
        </h2>
        <button type="button" onClick={() => onClose()} aria-label={closeLabel} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-text">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
    </dialog>
  );
}
