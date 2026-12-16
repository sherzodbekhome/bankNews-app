"use client";

import { useState, type FormEvent } from "react";
import { useI18n } from "@/i18n/i18n-provider";
import { fill } from "@/i18n/fill";
import { apiFetch } from "@/lib/api";
import { CURRENCIES, type CurrencyCode } from "@/lib/config";
import { formatNumber, formatRate } from "@/lib/format";
import { formatStamp } from "@/lib/rates/dates";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { NumberField, readNumber } from "../calculator/calc-ui";
import { CurrencyBadge } from "../currency-badge";
import { useMarket } from "../market-provider";

export type Alert = { id: number; currency: string; direction: "above" | "below"; threshold: number; created_at?: string | null };
export type AlertsState = { status: "loading" | "ready" | "error"; alerts: Alert[] };
// Ro'yxat funksiya orqali yangilanadi: ikki o'chirish bir vaqtda tugasa, ikkinchisi birinchisining natijasini
// eski ro'yxat bilan ustidan yozib, o'chirilgan ogohlantirishni qaytarib ko'rsatmasligi uchun
export type AlertsUpdate = (update: (alerts: Alert[]) => Alert[]) => void;

// Server bilan bir xil cheklovlar (backend auth_handler.parse_alert, MAX_ALERTS_PER_USER)
export const MAX_ALERTS = 20;
const MAX_THRESHOLD = 1e9;

function AlertForm({ count, onAdded }: { count: number; onAdded: (alert: Alert) => void }) {
  const { dict } = useI18n();
  const t = dict.cabinet;
  const toast = useToast();
  const { cbu } = useMarket();
  const [currency, setCurrency] = useState<CurrencyCode>("USD");
  const [direction, setDirection] = useState<Alert["direction"]>("above");
  const [threshold, setThreshold] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);

  const parsed = readNumber(threshold, (value) => value > 0 && value <= MAX_THRESHOLD);
  const current = cbu[currency]?.rate;
  const full = count >= MAX_ALERTS;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!parsed.ok || full) return;
    setBusy(true);
    try {
      const body = { currency, direction, threshold: parsed.value };
      const result = await apiFetch<{ id: number }>("/api/user/alerts", { method: "POST", body });
      onAdded({ id: result.id, ...body, created_at: new Date().toISOString() });
      setThreshold("");
      setTouched(false);
      toast(t.alertSaved, "success");
    } catch {
      toast(t.loadFailed, "danger");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-[7rem_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-start">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="alert-currency" className="text-sm font-semibold text-text">
          {dict.common.currency}
        </label>
        <Select id="alert-currency" value={currency} onChange={(event) => setCurrency(event.target.value as CurrencyCode)}>
          {CURRENCIES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="alert-direction" className="text-sm font-semibold text-text">
          {t.direction}
        </label>
        <Select id="alert-direction" value={direction} onChange={(event) => setDirection(event.target.value as Alert["direction"])}>
          <option value="above">{t.above}</option>
          <option value="below">{t.below}</option>
        </Select>
      </div>
      <NumberField
        label={t.threshold}
        value={threshold}
        onChange={setThreshold}
        error={touched && !parsed.ok ? dict.calc.invalid : undefined}
        hint={current ? fill(t.currentRate, { rate: formatRate(current) }) : undefined}
      />
      {/* Yorliq balandligiga teng bo'sh joy — tugma maydonlar bilan bir chiziqda turadi */}
      <div className="flex flex-col gap-1.5">
        <span aria-hidden="true" className="hidden h-5 sm:block" />
        <Button type="submit" loading={busy} disabled={full}>
          {t.add}
        </Button>
      </div>
      {full && <p className="text-sm text-warning sm:col-span-4">{t.alertLimit}</p>}
    </form>
  );
}

export function AlertsPanel({ state, onChange, onRetry }: { state: AlertsState; onChange: AlertsUpdate; onRetry: () => void }) {
  const { dict } = useI18n();
  const t = dict.cabinet;
  const toast = useToast();
  const [deleting, setDeleting] = useState<number | null>(null);

  const remove = async (alert: Alert) => {
    setDeleting(alert.id);
    try {
      await apiFetch(`/api/user/alerts/${alert.id}`, { method: "DELETE" });
      onChange((alerts) => alerts.filter((item) => item.id !== alert.id));
      toast(t.alertDeleted, "success");
    } catch {
      toast(t.loadFailed, "danger");
    } finally {
      setDeleting(null);
    }
  };

  return (
    <Card>
      <CardHeader title={t.alertsTitle} description={t.alertsDesc} />
      <CardBody className="flex flex-col gap-5">
        {state.status === "loading" && (
          <div className="flex flex-col gap-2" aria-busy="true">
            <Skeleton className="h-11" />
            <Skeleton className="h-11" />
          </div>
        )}
        {state.status === "error" && (
          <Notice
            tone="danger"
            action={
              <Button size="sm" variant="outline" onClick={onRetry}>
                {dict.common.retry}
              </Button>
            }
          >
            {t.loadFailed}
          </Notice>
        )}
        {state.status === "ready" && (
          <>
            <AlertForm count={state.alerts.length} onAdded={(alert) => onChange((alerts) => [alert, ...alerts])} />
            {state.alerts.length ? (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {state.alerts.map((alert) => (
                  <li key={alert.id} className="flex items-center gap-3 px-4 py-3">
                    <CurrencyBadge code={alert.currency} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="num font-semibold text-text">
                        {alert.currency} {alert.direction === "above" ? "≥" : "≤"} {formatNumber(alert.threshold, alert.threshold < 100 ? 2 : 0)}{" "}
                        {dict.common.sum}
                      </p>
                      <p className="text-xs text-muted">
                        {alert.direction === "above" ? t.above : t.below}
                        {alert.created_at ? ` · ${formatStamp(alert.created_at, false)}` : ""}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => remove(alert)}
                      loading={deleting === alert.id}
                      aria-label={fill(t.alertDelete, { code: alert.currency })}
                    >
                      {dict.common.delete}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t.alertsEmpty}</p>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
