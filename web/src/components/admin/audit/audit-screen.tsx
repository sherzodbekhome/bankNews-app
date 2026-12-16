"use client";

import Link from "next/link";
import { useState } from "react";
import { adminApi } from "@/lib/admin/api";
import { fmtAgo, fmtDateTime } from "@/lib/admin/format";
import type { AuditEntry } from "@/lib/admin/types";
import { useAdminQuery, useNow } from "@/lib/admin/use-admin-query";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { ErrorNotice } from "../error-notice";
import { IconJournal } from "../icons";
import { PageHeader } from "../page-header";
import { Pagination } from "../pagination";
import { TableSkeleton } from "../table-skeleton";

type Tone = "neutral" | "primary" | "accent" | "success" | "danger" | "warning";

// Backend amal kodlari → odamga tushunarli nom (noma'lum kod bo'lsa — kodning o'zi ko'rinadi)
const ACTIONS: Record<string, { label: string; tone: Tone }> = {
  "settings.update": { label: "Sozlamalar oʻzgartirildi", tone: "accent" },
  "user.block": { label: "Foydalanuvchi bloklandi", tone: "danger" },
  "user.unblock": { label: "Blokdan chiqarildi", tone: "success" },
  "broadcast.create": { label: "Xabar yuborildi", tone: "primary" },
  "channel_post.create": { label: "Kanal posti yaratildi", tone: "primary" },
  "channel_post.delete": { label: "Kanal posti bekor qilindi", tone: "warning" },
  "bank_product.create": { label: "Mahsulot qoʻshildi", tone: "success" },
  "bank_product.update": { label: "Mahsulot oʻzgartirildi", tone: "neutral" },
  "bank_product.delete": { label: "Mahsulot yashirildi", tone: "warning" },
  "rate.set": { label: "Kurs qoʻlda kiritildi", tone: "neutral" },
  "data.refresh": { label: "Kurslarni yangilash boshlandi", tone: "neutral" },
};

const DETAIL_LABELS: Record<string, string> = {
  reason: "sabab",
  lang: "til",
  total: "jami",
  has_media: "media",
  has_photo: "rasm",
  text: "matn",
  send_at: "vaqt",
  bank: "bank",
  kind: "turi",
  rate: "foiz",
  buy: "olish",
  sell: "sotish",
  fields: "maydonlar",
  changed: "oʻzgardi",
};

export function AuditScreen() {
  const [page, setPage] = useState(1);
  const now = useNow();
  const audit = useAdminQuery(`audit:${page}`, (signal) => adminApi.audit(page, signal));
  const list = audit.data ?? audit.lastData;

  return (
    <>
      <PageHeader
        title="Jurnal"
        description="Adminlar bajargan barcha amallar: kim, qachon, nimani oʻzgartirdi. Sir qiymatlari jurnalga yozilmaydi."
      />
      <Card>
        {audit.error ? <ErrorNotice error={audit.error} onRetry={audit.reload} className="m-4" /> : null}
        {audit.loading && !list ? (
          <TableSkeleton rows={8} columns={4} />
        ) : list && list.items.length === 0 ? (
          <EmptyState icon={<IconJournal className="size-8" />} title="Jurnal boʻsh" description="Admin panelda biror amal bajarilgach shu yerda koʻrinadi." />
        ) : list ? (
          <div className={cn("transition-opacity", audit.refreshing && "opacity-60")}>
            <TableWrap className="relative">
              <Table className="min-w-[820px]">
                <caption className="sr-only">Admin amallari jurnali</caption>
                <THead>
                  <tr>
                    <TH>Vaqt</TH>
                    <TH>Admin</TH>
                    <TH>Amal</TH>
                    <TH>Obyekt</TH>
                    <TH>Tafsilotlar</TH>
                  </tr>
                </THead>
                <TBody>
                  {list.items.map((entry) => (
                    <AuditRow key={entry.id} entry={entry} now={now} />
                  ))}
                </TBody>
              </Table>
            </TableWrap>
            <div className="border-t border-line p-4">
              <Pagination page={list.page} pageSize={list.page_size} total={list.total} onChange={setPage} />
            </div>
          </div>
        ) : null}
      </Card>
    </>
  );
}

function AuditRow({ entry, now }: { entry: AuditEntry; now: number }) {
  const action = ACTIONS[entry.action] ?? { label: entry.action, tone: "neutral" as Tone };
  const details = describeDetails(entry.details);
  return (
    <TR>
      <TD className="align-top whitespace-nowrap">
        <span className="num text-text">{fmtDateTime(entry.created_at)}</span>
        <p className="text-xs text-muted">{fmtAgo(entry.created_at, now)}</p>
      </TD>
      <TD className="align-top">
        <p className="font-semibold whitespace-nowrap text-text">{entry.actor_name || "—"}</p>
        {entry.actor_uid && <p className="font-mono text-xs text-muted">{entry.actor_uid}</p>}
      </TD>
      <TD className="align-top">
        <Badge tone={action.tone}>{action.label}</Badge>
      </TD>
      <TD className="max-w-52 align-top">
        <Target entry={entry} />
      </TD>
      <TD className="max-w-96 align-top">
        {details.length ? (
          <ul className="space-y-0.5 text-xs text-muted">
            {details.map((line) => (
              <li key={line} className="break-words">
                {line}
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-xs text-muted">—</span>
        )}
      </TD>
    </TR>
  );
}

function Target({ entry }: { entry: AuditEntry }) {
  if (!entry.target) return <span className="text-muted">—</span>;
  if (entry.action.startsWith("user.")) {
    return (
      <Link href={`/admin/foydalanuvchilar/?uid=${encodeURIComponent(entry.target)}`} className="font-mono text-xs break-all text-primary hover:underline">
        {entry.target}
      </Link>
    );
  }
  if (entry.action === "settings.update") {
    return <span className="font-mono text-xs break-words text-text">{entry.target.split(",").join(", ")}</span>;
  }
  // Raqamli ID (mahsulot, post) yolg'iz "1" bo'lib qolmasin — "#1" ko'rinishida
  const label = /^\d+$/.test(entry.target) ? `#${entry.target}` : entry.target;
  return <span className="font-mono text-xs break-all text-text">{label}</span>;
}

// {reason:"spam", fields:{rate:24}} → ["sabab: spam", "maydonlar: rate = 24"]; seed belgisi ko'rsatilmaydi
function describeDetails(details: Record<string, unknown>): string[] {
  return Object.entries(details ?? {})
    .filter(([key]) => key !== "seed")
    .map(([key, value]) => `${DETAIL_LABELS[key] ?? key}: ${formatValue(value)}`);
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "ha" : "yoʻq";
  if (Array.isArray(value)) return value.map(formatValue).join(", ") || "[]";
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => `${k} = ${formatValue(v)}`)
      .join("; ");
  }
  const text = String(value);
  return text.length > 160 ? `${text.slice(0, 160)}…` : text;
}
