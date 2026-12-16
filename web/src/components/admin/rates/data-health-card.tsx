"use client";

import Link from "next/link";
import { useState } from "react";
import { adminApi } from "@/lib/admin/api";
import { errorCode, errorText, uzQuotes } from "@/lib/admin/errors";
import { fmtAgo, fmtDateTime, fmtMinutes } from "@/lib/admin/format";
import { formatRate } from "@/lib/format";
import type { WorkflowRun } from "@/lib/admin/types";
import { useAdminQuery, useNow } from "@/lib/admin/use-admin-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { ErrorNotice } from "../error-notice";
import { IconAlert, IconCheck, IconExternal, IconRefresh } from "../icons";

// Kurslar manbasi (banks_data.json, GitHub Action kuniga 3 marta yangilaydi) qanchalik yangi
// va "Hozir yangilash" — workflow_dispatch (sozlamadagi github_token kerak)

const REFRESH_ERRORS: Record<string, string> = {
  no_token: "GitHub token sozlanmagan — Texnik sozlamalar → Integratsiyalar.",
  cooldown: "Yangilash yaqinda boshlangan — bir daqiqadan soʻng urinib koʻring.",
};

export function DataHealthCard() {
  const toast = useToast();
  const now = useNow();
  const health = useAdminQuery("data-health", (signal) => adminApi.dataHealth(signal));
  const [refreshing, setRefreshing] = useState(false);
  const data = health.data ?? health.lastData;

  const refresh = async () => {
    setRefreshing(true);
    try {
      const result = await adminApi.dataRefresh();
      toast(result.message ? uzQuotes(result.message) : "Yangilash boshlandi", "success");
      health.reload();
    } catch (error) {
      const code = errorCode(error) ?? "";
      toast(REFRESH_ERRORS[code] ?? errorText(error), "danger");
    } finally {
      setRefreshing(false);
    }
  };

  const banks = data?.banks_data;
  return (
    <Card>
      <CardHeader
        title="Maʼlumot manbasi"
        description="Bank kurslari fayli GitHub Action orqali kuniga 3 marta yangilanadi. 13 soatdan eski boʻlsa — eskirgan."
        action={
          <Button size="sm" variant="outline" onClick={() => void refresh()} loading={refreshing} disabled={!data?.can_trigger}>
            {!refreshing && <IconRefresh className="size-4" />} Hozir yangilash
          </Button>
        }
      />
      <CardBody>
        {health.error && !data ? <ErrorNotice error={health.error} onRetry={health.reload} /> : null}
        {!data && !health.error && <Skeleton className="h-40 w-full" />}
        {data && banks && (
          <div className="space-y-5">
            {!data.can_trigger && (
              <p className="text-sm text-muted">
                «Hozir yangilash» uchun{" "}
                <Link href="/admin/sozlamalar/#integrations" className="font-semibold text-primary underline-offset-2 hover:underline">
                  GitHub token
                </Link>{" "}
                kerak (Actions: write).
              </p>
            )}
            <div className="flex flex-wrap items-start gap-x-10 gap-y-4">
              <div className="flex items-start gap-3">
                <span
                  className={
                    banks.stale
                      ? "inline-flex size-10 items-center justify-center rounded-xl bg-warning-soft text-warning"
                      : "inline-flex size-10 items-center justify-center rounded-xl bg-success-soft text-success"
                  }
                >
                  {banks.stale ? <IconAlert className="size-5" /> : <IconCheck className="size-5" />}
                </span>
                <div>
                  <p className="font-bold text-text">{banks.stale ? "Kurslar eskirgan" : "Kurslar yangi"}</p>
                  <p className="text-sm text-muted">
                    {banks.updated ? (
                      <>
                        {fmtDateTime(banks.updated)} · {fmtMinutes(banks.age_minutes)} oldin
                      </>
                    ) : (
                      "Yangilangan vaqti nomaʼlum"
                    )}
                    {banks.source && <> · manba: {banks.source}</>}
                  </p>
                </div>
              </div>
              <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                {Object.entries(banks.currencies).map(([code, info]) => (
                  <div key={code}>
                    <dt className="text-xs text-muted">{code}</dt>
                    <dd className="num font-semibold text-text">{info.banks} bank</dd>
                  </div>
                ))}
                {Object.entries(banks.cbu).map(([code, value]) => (
                  <div key={`cbu-${code}`}>
                    <dt className="text-xs text-muted">MB {code}</dt>
                    <dd className="num font-semibold text-text">{formatRate(value)}</dd>
                  </div>
                ))}
                <div>
                  <dt className="text-xs text-muted">Metallar</dt>
                  <dd className="font-semibold text-text">{banks.metals ? fmtDateTime(banks.metals_updated) : "maʼlumot yoʻq"}</dd>
                </div>
              </dl>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">Oxirgi yangilashlar (GitHub Actions)</h3>
              {data.workflow === null ? (
                <p className="text-sm text-muted">GitHub bilan bogʻlanib boʻlmadi (internet yoki soʻrov limiti) — birozdan soʻng yangilanadi.</p>
              ) : data.workflow.runs.length === 0 ? (
                <p className="text-sm text-muted">Hali ishga tushmagan.</p>
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {data.workflow.runs.map((run) => (
                    <li key={run.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                      <span className="flex items-center gap-2">
                        <RunBadge run={run} />
                        <span className="num text-muted" title={fmtDateTime(run.created_at)}>
                          {fmtAgo(run.created_at, now)}
                        </span>
                      </span>
                      {run.html_url && (
                        <a href={run.html_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                          GitHubʼda ochish <IconExternal className="size-3.5" />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function RunBadge({ run }: { run: WorkflowRun }) {
  if (run.status !== "completed") return <Badge tone="primary">Ishlamoqda</Badge>;
  if (run.conclusion === "success") return <Badge tone="success">Muvaffaqiyatli</Badge>;
  if (run.conclusion === "failure") return <Badge tone="danger">Xato</Badge>;
  return <Badge>{run.conclusion === "cancelled" ? "Bekor qilingan" : run.conclusion || "Nomaʼlum"}</Badge>;
}
