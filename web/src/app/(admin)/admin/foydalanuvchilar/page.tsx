import type { Metadata } from "next";
import { Suspense } from "react";
import { UsersScreen } from "@/components/admin/users/users-screen";
import { TableSkeleton } from "@/components/admin/table-skeleton";

export const metadata: Metadata = { title: "Foydalanuvchilar" };

// Filtrlar va ochiq drawer URL query da (?q=&platform=&status=&page=&uid=) — useSearchParams
// statik eksportda Suspense ichida bo'lishi shart
export default function UsersPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={8} columns={6} />}>
      <UsersScreen />
    </Suspense>
  );
}
