"use client";

import type { ReactNode, SyntheticEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

// Qaytarib bo'lmaydigan amallar (bloklash, yuborish, o'chirish) oldidan tasdiqlash oynasi
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  tone = "primary",
  busy = false,
  confirmDisabled = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: ReactNode;
  children?: ReactNode;
  confirmLabel: string;
  tone?: "primary" | "danger";
  busy?: boolean;
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={(event?: SyntheticEvent) => {
        // ui/Dialog <dialog onClose> hodisasini bizga uzatadi. Drawer ichidagi tasdiqlash oynasi yopilganda
        // React "close" ni ota <dialog> ga ham yetkazadi va drawer ham yopilib qoladi — shu yerda to'xtatamiz.
        event?.stopPropagation();
        // Escape bilan brauzer oynani allaqachon yopgan bo'lsa holat ham moslashsin; X/fon bosilganda band paytida yopilmaydi
        if (event?.type === "close" || !busy) onClose();
      }}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Bekor qilish
          </Button>
          <Button variant={tone === "danger" ? "danger" : "primary"} loading={busy} disabled={confirmDisabled} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm leading-relaxed text-text">{children}</div>
    </Dialog>
  );
}
