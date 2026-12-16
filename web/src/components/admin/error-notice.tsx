"use client";

import Link from "next/link";
import { useAuth } from "@/lib/auth/auth-provider";
import { describeError } from "@/lib/admin/errors";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

// So'rov xatosi uchun yagona blok: tushunarli matn + "Qayta urinish".
// 503 (DB yo'q) — tayyorlik ro'yxatiga havola; 401 — qayta kirish tugmasi.
export function ErrorNotice({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const { signOut } = useAuth();
  const info = describeError(error);

  let action = onRetry ? (
    <Button size="sm" variant="outline" onClick={onRetry}>
      Qayta urinish
    </Button>
  ) : null;
  if (info.kind === "auth") {
    action = (
      <Button size="sm" variant="outline" onClick={() => void signOut()}>
        Qayta kirish
      </Button>
    );
  }

  return (
    <Notice tone={info.kind === "db" ? "warning" : "danger"} title={info.title} action={action} className={className}>
      {info.message}
      {info.kind === "db" && (
        <>
          {" "}
          <Link href="/admin/sozlamalar/" className="font-semibold underline underline-offset-2">
            Texnik sozlamalarga oʻtish
          </Link>
        </>
      )}
    </Notice>
  );
}
