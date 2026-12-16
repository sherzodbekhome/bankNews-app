import { Badge } from "@/components/ui/badge";
import type { BroadcastLang, BroadcastStatus } from "@/lib/admin/types";

export const LANG_LABEL: Record<BroadcastLang, string> = {
  all: "Barcha tillar",
  uz: "Oʻzbekcha",
  ru: "Ruscha",
  en: "Inglizcha",
};

// Tanlov tugmalari uchun qisqa nomlar (390 px ekranga sig'sin)
export const LANG_SHORT: Record<BroadcastLang, string> = { all: "Hammasi", uz: "Oʻzbek", ru: "Rus", en: "Ingliz" };

const STATUS: Record<BroadcastStatus, { label: string; tone: "neutral" | "primary" | "success" | "danger" | "warning" }> = {
  queued: { label: "Navbatda", tone: "neutral" },
  running: { label: "Yuborilmoqda", tone: "primary" },
  done: { label: "Yakunlandi", tone: "success" },
  failed: { label: "Xato bilan toʻxtadi", tone: "danger" },
  interrupted: { label: "Server qayta ishga tushdi", tone: "warning" },
};

export function isActiveStatus(status: BroadcastStatus | undefined): boolean {
  return status === "queued" || status === "running";
}

export function BroadcastStatusBadge({ status }: { status: BroadcastStatus }) {
  const meta = STATUS[status] ?? { label: status, tone: "neutral" as const };
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}
