import type { Metadata } from "next";
import { AuditScreen } from "@/components/admin/audit/audit-screen";

export const metadata: Metadata = { title: "Jurnal" };

export default function AuditPage() {
  return <AuditScreen />;
}
