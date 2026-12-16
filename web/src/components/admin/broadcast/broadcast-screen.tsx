"use client";

import { useState } from "react";
import { adminApi } from "@/lib/admin/api";
import { fmtDateTime, fmtTime } from "@/lib/admin/format";
import type { BroadcastItem, BroadcastJob } from "@/lib/admin/types";
import { useAdminQuery } from "@/lib/admin/use-admin-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { ErrorNotice } from "../error-notice";
import { IconClose, IconSend } from "../icons";
import { PageHeader } from "../page-header";
import { Pagination } from "../pagination";
import { TableSkeleton } from "../table-skeleton";
import { BroadcastComposer } from "./broadcast-composer";
import { BroadcastStatusBadge, LANG_LABEL, isActiveStatus } from "./broadcast-labels";
import { DeliveryMeter } from "./delivery-meter";

const JOB_POLL_MS = 2000;
const HISTORY_POLL_MS = 5000;

export function BroadcastScreen() {
  const [job, setJob] = useState<BroadcastJob | null>(null);
  const [page, setPage] = useState(1);
  const [anyRunning, setAnyRunning] = useState(false);
  // Ishlayotgan yuborish bo'lsa tarix har 5 s da jim yangilanadi (backend jonli progressni tarixga qo'shib beradi)
  const history = useAdminQuery(
    `broadcasts:${page}`,
    async (signal) => {
      const result = await adminApi.broadcasts(page, signal);
      setAnyRunning(result.items.some((item) => isActiveStatus(item.status)));
      return result;
    },
    { intervalMs: anyRunning ? HISTORY_POLL_MS : undefined },
  );
  const list = history.data ?? history.lastData;

  return (
    <>
      <PageHeader
        title="Xabar yuborish"
        description="Bot orqali barcha foydalanuvchilarga eʼlon yuborish. Har bir yuborish jurnalga yoziladi."
      />
      <div className="grid gap-6 2xl:grid-cols-5">
        <div className="space-y-6 2xl:col-span-2">
          <BroadcastComposer
            onStarted={(started) => {
              setJob(started);
              setPage(1);
              history.reload();
            }}
          />
          {job && <JobProgress initial={job} onDismiss={() => setJob(null)} onFinished={history.reload} />}
        </div>

        <Card className="min-w-0 2xl:col-span-3">
          <CardHeader title="Yuborilganlar tarixi" description="Eng yangisi birinchi. Ishlayotgan yuborishlar oʻz-oʻzidan yangilanadi." />
          <div className="mt-4">
            {history.error ? <ErrorNotice error={history.error} onRetry={history.reload} className="mx-5 mb-4" /> : null}
            {history.loading && !list ? (
              <TableSkeleton rows={5} columns={4} />
            ) : list && list.items.length === 0 ? (
              <EmptyState icon={<IconSend className="size-8" />} title="Hali xabar yuborilmagan" description="Birinchi xabarni chapdagi forma orqali yuboring." />
            ) : list ? (
              <div className={cn("transition-opacity", history.refreshing && "opacity-60")}>
                <HistoryTable items={list.items} />
                <div className="border-t border-line p-4">
                  <Pagination page={list.page} pageSize={list.page_size} total={list.total} onChange={setPage} />
                </div>
              </div>
            ) : null}
          </div>
        </Card>
      </div>
    </>
  );
}

function JobProgress({ initial, onDismiss, onFinished }: { initial: BroadcastJob; onDismiss: () => void; onFinished: () => void }) {
  const [finishedId, setFinishedId] = useState<string | null>(null);
  const status = useAdminQuery(
    `job:${initial.job_id}`,
    async (signal) => {
      const job = await adminApi.broadcastStatus(initial.job_id, signal);
      // Tugaganda tarix bir marta yangilansin (yakuniy sonlar bilan)
      if (!isActiveStatus(job.status) && finishedId !== job.job_id) {
        setFinishedId(job.job_id);
        onFinished();
      }
      return job;
    },
    { intervalMs: isActiveStatus(initial.status) && finishedId !== initial.job_id ? JOB_POLL_MS : undefined },
  );
  const job = status.data ?? initial;
  const active = isActiveStatus(job.status);

  return (
    <Card aria-live="polite">
      <CardHeader
        title="Joriy yuborish"
        description={`Boshlangan: ${job.started_at ? fmtTime(job.started_at * 1000) : "—"}${job.finished_at ? ` · tugagan: ${fmtTime(job.finished_at * 1000)}` : ""}`}
        action={
          <div className="flex items-center gap-2">
            <BroadcastStatusBadge status={job.status} />
            {!active && (
              <Button variant="ghost" size="sm" onClick={onDismiss} aria-label="Yopish">
                <IconClose className="size-4" />
              </Button>
            )}
          </div>
        }
      />
      <CardBody>
        <DeliveryMeter sent={job.sent} failed={job.failed} total={job.total} />
        {status.error ? <ErrorNotice error={status.error} onRetry={status.reload} className="mt-3" /> : null}
        {job.status === "failed" && (
          <p className="mt-3 text-sm text-muted">Yuborish xato bilan toʻxtadi — bot tokeni yoki Telegram ulanishini tekshiring.</p>
        )}
      </CardBody>
    </Card>
  );
}

function HistoryTable({ items }: { items: BroadcastItem[] }) {
  return (
    <TableWrap className="relative">
      <Table className="min-w-[720px]">
        <caption className="sr-only">Yuborilgan xabarlar</caption>
        <THead>
          <tr>
            <TH>Sana</TH>
            <TH>Xabar</TH>
            <TH>Til</TH>
            <TH>Holat</TH>
            <TH>Natija</TH>
          </tr>
        </THead>
        <TBody>
          {items.map((item) => (
            <TR key={item.id}>
              <TD className="num whitespace-nowrap text-muted">{fmtDateTime(item.created_at)}</TD>
              <TD className="max-w-72">
                <p className="line-clamp-2 text-text" title={item.text}>
                  {item.text || <span className="text-muted">(faqat media)</span>}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  {item.has_media && <Badge>Media</Badge>}
                  {item.created_by && <span>{item.created_by}</span>}
                </p>
              </TD>
              <TD className="whitespace-nowrap">{LANG_LABEL[item.lang] ?? item.lang}</TD>
              <TD>
                <BroadcastStatusBadge status={item.status} />
              </TD>
              <TD>
                <DeliveryMeter compact sent={item.sent} failed={item.failed} total={item.total} label={`Natija: ${item.text.slice(0, 40)}`} />
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </TableWrap>
  );
}
