"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { apiFetch } from "@/lib/api";
import { usePublicConfig } from "@/lib/public-config";
import { formatNumber, formatRate } from "@/lib/format";
import { formatStamp } from "@/lib/rates/dates";
import { analysisParagraphs, signalLevel, type AnalysisPayload } from "@/lib/rates/analysis";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { ChangeIndicator } from "./change-indicator";

type Status = "loading" | "ready" | "failed";

const LEVEL_TONE = { strong: "success", moderate: "warning", weak: "danger" } as const;

// Kesh modul darajasida: sahifalar orasida yurganda Gemini qayta chaqirilmaydi (server ham 30 daqiqa keshlaydi)
let cached: AnalysisPayload | null = null;

function SignalRow({ label, value }: { label: string; value: string | undefined }) {
  const { dict } = useI18n();
  const level = signalLevel(value);
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <span className="text-sm text-text">{label}</span>
      {level ? <Badge tone={LEVEL_TONE[level]}>{dict.analysisPage[level]}</Badge> : <span className="text-muted">—</span>}
    </li>
  );
}

function Metric({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="num text-sm font-semibold text-text">{children}</dd>
    </div>
  );
}

export function AiAnalysis() {
  const { dict } = useI18n();
  const t = dict.analysisPage;
  const config = usePublicConfig();
  const [payload, setPayload] = useState<AnalysisPayload | null>(cached);
  const [status, setStatus] = useState<Status>(cached ? "ready" : "loading");

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      // Render bepul serveri uxlab qolgan bo'lsa birinchi javob ~1 daqiqa
      const data = await apiFetch<AnalysisPayload>("/api/ai/analyze", { auth: false, timeoutMs: 70_000 });
      cached = data;
      setPayload(data);
      setStatus("ready");
    } catch {
      setStatus("failed");
    }
  }, []);

  const disabled = config?.ai_enabled === false;

  useEffect(() => {
    if (disabled || cached) return;
    let alive = true;
    apiFetch<AnalysisPayload>("/api/ai/analyze", { auth: false, timeoutMs: 70_000 })
      .then((data) => {
        cached = data;
        if (!alive) return;
        setPayload(data);
        setStatus("ready");
      })
      .catch(() => alive && setStatus("failed"));
    return () => {
      alive = false;
    };
  }, [disabled]);

  if (disabled) return <Notice tone="warning">{t.disabled}</Notice>;

  const paragraphs = analysisParagraphs(payload?.analysis);
  const metrics = payload?.metrics ?? {};
  const generated = payload?.ts ? new Date(payload.ts * 1000).toISOString() : null;

  return (
    <div className="flex flex-col gap-6">
      <Notice tone="warning" title={t.disclaimerTitle}>
        {t.disclaimer}
      </Notice>
      {t.langNote && <Notice>{t.langNote}</Notice>}

      {status === "failed" && (
        <Notice
          tone="danger"
          action={
            <Button size="sm" variant="outline" onClick={load}>
              {dict.common.retry}
            </Button>
          }
        >
          {t.failed}
        </Notice>
      )}

      {status === "loading" && (
        <Card aria-busy="true">
          <CardBody className="flex flex-col gap-3">
            <p className="text-sm text-muted" role="status">
              {t.loading}
            </p>
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-10/12" />
            <Skeleton className="h-4 w-9/12" />
            <Skeleton className="h-4 w-11/12" />
          </CardBody>
        </Card>
      )}

      {status === "ready" && payload && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Card>
            <CardHeader
              title={t.textTitle}
              action={
                <Button size="sm" variant="outline" onClick={load}>
                  {t.refresh}
                </Button>
              }
            />
            <CardBody className="flex flex-col gap-3">
              <div lang="uz" className="flex flex-col gap-3 text-base leading-relaxed text-text">
                {paragraphs.map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
              <p className="border-t border-line pt-3 text-xs text-muted">
                {generated && (
                  <>
                    {t.generated}: <time dateTime={generated} className="num">{formatStamp(generated)}</time> ·{" "}
                  </>
                )}
                {t.source}: {payload.source === "ai" ? t.sourceAi : t.sourceData}
              </p>
            </CardBody>
          </Card>
          <div className="flex flex-col gap-6">
            <Card>
              <CardHeader title={t.signalsTitle} />
              <div className="px-5 pt-2 pb-3">
                <ul className="divide-y divide-line">
                  <SignalRow label={t.signalBuy} value={payload.signals?.buy} />
                  <SignalRow label={t.signalSell} value={payload.signals?.sell} />
                  <SignalRow label={t.signalHold} value={payload.signals?.hold} />
                </ul>
              </div>
            </Card>
            <Card>
              <CardHeader title={t.metricsTitle} />
              <div className="px-5 pt-2 pb-3">
                <dl className="divide-y divide-line">
                  <Metric label={t.usdCbu}>{metrics.usd_cbu ? `${formatRate(metrics.usd_cbu)} ${dict.common.sum}` : "—"}</Metric>
                  <Metric label={t.trend7d}>
                    <ChangeIndicator diff={metrics.trend_7d_pct ?? null} showPct={false} unit="%" />
                  </Metric>
                  <Metric label={t.avgSpread}>
                    {metrics.avg_spread ? `${formatNumber(metrics.avg_spread)} ${dict.common.sum}` : "—"}
                    {metrics.avg_spread_pct ? ` (${formatNumber(metrics.avg_spread_pct, 2)}%)` : ""}
                  </Metric>
                </dl>
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
