"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

type Tone = "info" | "success" | "danger";
type Toast = { id: number; message: ReactNode; tone: Tone };

const ToastContext = createContext<((message: ReactNode, tone?: Tone) => void) | null>(null);

// Qisqa xabarlar ("Saqlandi", "Xato") — ekran o'quvchiga aria-live orqali o'qiladi
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const show = useCallback((message: ReactNode, tone: Tone = "info") => {
    const id = nextId.current++;
    setToasts((list) => [...list.slice(-2), { id, message, tone }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4500);
  }, []);

  const value = useMemo(() => show, [show]);
  const containerRef = useRef<HTMLDivElement>(null);
  const count = toasts.length;

  // Ochiq modal <dialog> brauzerning "top layer" qatlamida — oddiy z-index uning ustiga chiqmaydi.
  // Shuning uchun konteyner popover: har yangi xabarda qayta ochilib top layer'ning eng tepasiga chiqadi.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof container.showPopover !== "function") return;
    if (container.matches(":popover-open")) container.hidePopover();
    if (count > 0) container.showPopover();
  }, [count, toasts]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        ref={containerRef}
        popover="manual"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-auto bottom-4 z-[100] mx-auto flex h-auto w-full max-w-md flex-col items-center gap-2 overflow-visible border-0 bg-transparent p-0 px-4"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === "danger" ? "alert" : "status"}
            className={cn(
              "pointer-events-auto max-w-md rounded-xl px-4 py-3 text-sm font-medium shadow-2xl",
              // Qorong'i mavzuda success/danger ranglari och — matn to'q bo'lishi kerak (kontrast ≥ 4.5:1)
              toast.tone === "success" && "bg-success text-white dark:text-[#0a1628]",
              toast.tone === "danger" && "bg-danger text-white dark:text-[#0a1628]",
              toast.tone === "info" && "bg-text text-bg",
            )}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast faqat ToastProvider ichida ishlatiladi");
  return show;
}
