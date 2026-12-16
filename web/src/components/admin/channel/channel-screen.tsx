"use client";

import Link from "next/link";
import { useState } from "react";
import { adminApi } from "@/lib/admin/api";
import { errorText } from "@/lib/admin/errors";
import { fmtDate, fmtDateTime, fmtTime } from "@/lib/admin/format";
import type { ChannelState, ScheduledPost, ScheduledPostStatus } from "@/lib/admin/types";
import { useAdminQuery } from "@/lib/admin/use-admin-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { ConfirmDialog } from "../confirm-dialog";
import { ErrorNotice } from "../error-notice";
import { IconExternal, IconMegaphone } from "../icons";
import { TimeListInput } from "../list-inputs";
import { PageHeader } from "../page-header";
import { Switch } from "../switch";
import { TableSkeleton } from "../table-skeleton";
import { NewPostForm } from "./new-post-form";

const POST_STATUS: Record<ScheduledPostStatus, { label: string; tone: "neutral" | "primary" | "success" | "danger" | "warning" }> = {
  pending: { label: "Kutilmoqda", tone: "primary" },
  sending: { label: "Yuborilmoqda", tone: "warning" },
  sent: { label: "Yuborildi", tone: "success" },
  failed: { label: "Xato", tone: "danger" },
  cancelled: { label: "Bekor qilingan", tone: "neutral" },
};

export function ChannelScreen() {
  const channel = useAdminQuery("channel", (signal) => adminApi.channel(signal));
  const data = channel.data ?? channel.lastData;

  return (
    <>
      <PageHeader
        title="Kanal postlari"
        description="Telegram kanalga avtomatik kurs postlari va qoʻlda yoziladigan (rejalashtirilgan) eʼlonlar."
        actions={
          data?.channel_url ? (
            <a
              href={data.channel_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-semibold text-text hover:bg-surface-2"
            >
              Kanalni ochish <IconExternal className="size-4" />
            </a>
          ) : null
        }
      />

      {channel.error ? <ErrorNotice error={channel.error} onRetry={channel.reload} className="mb-6" /> : null}

      {data && !data.channel_id && (
        <Notice tone="warning" title="Kanal ID sozlanmagan" className="mb-6">
          Postlar hech qayerga yuborilmaydi.{" "}
          <Link href="/admin/sozlamalar/#telegram" className="font-semibold underline underline-offset-2">
            Texnik sozlamalar → Telegram → Kanal ID
          </Link>{" "}
          ni toʻldiring (masalan @banknews yoki -100…). Bot kanalda admin boʻlishi kerak.
        </Notice>
      )}

      <div className="grid gap-6 2xl:grid-cols-5">
        <div className="space-y-6 2xl:col-span-2">
          {data ? (
            <AutoPostCard key={JSON.stringify(data.auto)} auto={data.auto} onSaved={channel.reload} />
          ) : (
            !channel.error && <Skeleton className="h-64 w-full rounded-2xl" />
          )}
          <NewPostForm onCreated={channel.reload} />
        </div>

        <div className="min-w-0 space-y-6 2xl:col-span-3">
          <Card>
            <CardHeader title="Rejalashtirilgan va qoʻlda yuborilgan postlar" description="Kutilayotgan postlar birinchi; vaqti kelganda server yuboradi." />
            <div className="mt-4">
              {channel.loading && !data ? (
                <TableSkeleton rows={4} columns={4} />
              ) : data && data.scheduled.length === 0 ? (
                <EmptyState icon={<IconMegaphone className="size-8" />} title="Post yoʻq" description="Chapdagi forma orqali birinchi postni yozing." />
              ) : data ? (
                <div className={cn("transition-opacity", channel.refreshing && "opacity-60")}>
                  <ScheduledTable posts={data.scheduled} onChanged={channel.reload} />
                </div>
              ) : null}
            </div>
          </Card>
          {data && <RecentSlots slots={data.recent_slots} />}
        </div>
      </div>
    </>
  );
}

// Avto-post: yoqish/o'chirish va vaqtlar — Sozlamalar API orqali saqlanadi (channel_auto_enabled, channel_post_times)
function AutoPostCard({ auto, onSaved }: { auto: ChannelState["auto"]; onSaved: () => void }) {
  const toast = useToast();
  const [enabled, setEnabled] = useState(auto.enabled);
  const [times, setTimes] = useState(auto.times);
  const [saving, setSaving] = useState(false);
  const dirty = enabled !== auto.enabled || [...times].sort().join(",") !== [...auto.times].sort().join(",");
  const sorted = [...times].sort();

  const save = async () => {
    setSaving(true);
    try {
      await adminApi.saveSettings({ channel_auto_enabled: enabled, channel_post_times: sorted });
      toast("Avto-post sozlamalari saqlandi", "success");
      onSaved();
    } catch (error) {
      toast(errorText(error), "danger");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader title="Avtomatik postlar" description="Har kuni belgilangan vaqtda (Toshkent) kanalga kurslar yuboriladi." />
      <CardBody className="space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-text">
              Avto-postlar
            </p>
            <p id="auto-hint" className="text-xs text-muted">
              {enabled ? "Yoqilgan" : "Oʻchirilgan — kanalga avtomatik post ketmaydi"}
            </p>
          </div>
          <Switch checked={enabled} onChange={setEnabled} label="Avto-postlar" describedBy="auto-hint" />
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold text-text">Vaqtlar</p>
          <TimeListInput value={times} onChange={setTimes} disabled={!enabled} />
          {sorted.length > 0 && (
            <p className="mt-2 text-xs text-muted">
              {sorted.length > 1 ? (
                <>
                  {sorted.slice(0, -1).join(", ")} — valyuta kurslari; <b>{sorted[sorted.length - 1]}</b> — kripto va metallar posti.
                </>
              ) : (
                <>{sorted[0]} — kripto va metallar posti.</>
              )}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2">
          {dirty && (
            <Button
              variant="ghost"
              onClick={() => {
                setEnabled(auto.enabled);
                setTimes(auto.times);
              }}
            >
              Bekor qilish
            </Button>
          )}
          <Button onClick={() => void save()} loading={saving} disabled={!dirty || (enabled && times.length === 0)}>
            Saqlash
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

function ScheduledTable({ posts, onChanged }: { posts: ScheduledPost[]; onChanged: () => void }) {
  const toast = useToast();
  const [target, setTarget] = useState<ScheduledPost | null>(null);
  const [busy, setBusy] = useState(false);

  const cancel = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await adminApi.deleteChannelPost(target.id);
      toast("Post bekor qilindi", "success");
      setTarget(null);
      onChanged();
    } catch (error) {
      toast(errorText(error), "danger");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <TableWrap className="relative">
        <Table className="min-w-[680px]">
          <caption className="sr-only">Kanal postlari</caption>
          <THead>
            <tr>
              <TH>Vaqt</TH>
              <TH>Matn</TH>
              <TH>Holat</TH>
              <TH>
                <span className="sr-only">Amallar</span>
              </TH>
            </tr>
          </THead>
          <TBody>
            {posts.map((post) => {
              const status = POST_STATUS[post.status] ?? { label: post.status, tone: "neutral" as const };
              return (
                <TR key={post.id}>
                  <TD className="num align-top whitespace-nowrap">
                    <span className={post.status === "pending" ? "font-semibold text-text" : "text-muted"}>{fmtDateTime(post.send_at)}</span>
                    {post.sent_at && <p className="text-xs text-muted">yuborildi {fmtDateTime(post.sent_at)}</p>}
                  </TD>
                  <TD className="max-w-80 align-top">
                    <p className="line-clamp-3 whitespace-pre-line text-text" title={post.text}>
                      {post.text}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                      {post.photo_url && (
                        <a href={post.photo_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                          Rasm <IconExternal className="size-3" />
                        </a>
                      )}
                      {post.created_by && <span>{post.created_by}</span>}
                    </p>
                    {post.error && <p className="mt-1 text-xs text-danger">{post.error}</p>}
                  </TD>
                  <TD className="align-top">
                    <Badge tone={status.tone}>{status.label}</Badge>
                  </TD>
                  <TD className="text-right align-top">
                    {post.status === "pending" && (
                      <Button variant="ghost" size="sm" onClick={() => setTarget(post)}>
                        Bekor qilish
                      </Button>
                    )}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </TableWrap>
      <ConfirmDialog
        open={target !== null}
        title="Postni bekor qilish"
        confirmLabel="Ha, bekor qilish"
        tone="danger"
        busy={busy}
        onConfirm={() => void cancel()}
        onClose={() => setTarget(null)}
      >
        <p>
          <b>{fmtDateTime(target?.send_at)}</b> da yuborilishi kerak boʻlgan post yuborilmaydi. U roʻyxatda «Bekor qilingan» boʻlib qoladi.
        </p>
        <blockquote className="line-clamp-4 rounded-xl border border-line bg-surface-2/60 p-3 whitespace-pre-line">{target?.text}</blockquote>
      </ConfirmDialog>
    </>
  );
}

// "auto_0900_2026-12-15" → 15.12.2026 · 09:00
function parseSlot(slot: string): { date: string; time: string } | null {
  const match = /^auto_(\d{2}):?(\d{2})_(\d{4}-\d{2}-\d{2})$/.exec(slot);
  return match ? { time: `${match[1]}:${match[2]}`, date: match[3] } : null;
}

function RecentSlots({ slots }: { slots: ChannelState["recent_slots"] }) {
  return (
    <Card>
      <CardHeader title="Oxirgi avto-postlar" description="Server tomonidan yuborilgan avtomatik postlar (eng yangisi birinchi)." />
      <CardBody>
        {slots.length === 0 ? (
          <p className="text-sm text-muted">Hali avto-post yuborilmagan.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {slots.map((item) => {
              const parsed = parseSlot(item.slot);
              return (
                <li key={item.slot} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2 text-sm">
                  <span className="num font-semibold text-text">{parsed ? `${fmtDate(parsed.date)} · ${parsed.time}` : item.slot}</span>
                  <span className="num text-xs text-muted" title="Haqiqiy yuborilgan vaqt">
                    {fmtTime(item.sent_at)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
