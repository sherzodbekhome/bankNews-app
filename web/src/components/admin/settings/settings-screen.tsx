"use client";

import { useEffect, useRef } from "react";
import { adminApi } from "@/lib/admin/api";
import type { ChecklistItem } from "@/lib/admin/types";
import { useAdminQuery } from "@/lib/admin/use-admin-query";
import { Card, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { ErrorNotice } from "../error-notice";
import { IconCheck, IconInfo, IconX } from "../icons";
import { PageHeader } from "../page-header";
import { SettingsGroupCard } from "./settings-group-card";

export function SettingsScreen() {
  const settings = useAdminQuery("settings", (signal) => adminApi.settings(signal));
  const data = settings.data ?? settings.lastData;
  const dirtyGroups = useRef<Set<string>>(new Set());

  // Saqlanmagan o'zgarish bilan sahifani yopsa/yangilasa — brauzer so'raydi
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirtyGroups.current.size > 0) event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  return (
    <>
      <PageHeader
        title="Texnik sozlamalar"
        description="Saytni ishga tushirish va boshqarish uchun kerakli hamma narsa shu yerda. Sirlar shifrlangan holda saqlanadi va hech qachon koʻrsatilmaydi."
      />
      {settings.error && !data ? <ErrorNotice error={settings.error} onRetry={settings.reload} className="mb-6" /> : null}

      {!data && !settings.error && (
        <div className="space-y-6">
          <Skeleton className="h-64 w-full rounded-2xl" />
          <Skeleton className="h-96 w-full rounded-2xl" />
        </div>
      )}

      {data && (
        <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="space-y-6 2xl:order-2 2xl:sticky 2xl:top-20">
            <Checklist items={data.checklist} />
          </div>
          <div className="min-w-0 space-y-6 2xl:order-1">
            {data.groups.map((group) => (
              // key: saqlangandan keyin yangi qiymatlar bilan forma qayta boshlanadi
              <SettingsGroupCard key={`${group.key}:${JSON.stringify(group.items)}`} group={group} onSaved={settings.reload} dirtyGroups={dirtyGroups} />
            ))}
          </div>
        </div>
      )}
    </>
  );
}

// Tayyorlik ro'yxati: deploy darajasidagi qiymatlar (serverda o'rnatiladi, paneldan o'zgarmaydi) + qo'lda qadamlar
function Checklist({ items }: { items: ChecklistItem[] }) {
  const automatic = items.filter((item) => !item.manual && item.ok !== null);
  const manual = items.filter((item) => item.manual || item.ok === null);
  const ready = automatic.filter((item) => item.ok).length;
  const allReady = ready === automatic.length;

  return (
    <Card id="tayyorlik">
      <CardHeader
        title="Tayyorlik roʻyxati"
        description="Server (Render → Environment) va tashqi xizmatlarda bajariladi — bu yerdan faqat holatini koʻrasiz."
      />
      <div className="px-5 pt-4">
        <div className={cn("rounded-xl px-4 py-3 text-sm font-semibold", allReady ? "bg-success-soft text-success" : "bg-warning-soft text-warning")}>
          <span className="num">
            {ready} / {automatic.length}
          </span>{" "}
          avtomatik tekshiruv tayyor{manual.length ? ` · ${manual.length} ta qoʻlda bajariladigan qadam` : ""}
        </div>
      </div>
      <ul className="divide-y divide-line px-5 py-2">
        {automatic.map((item) => (
          <ChecklistRow key={item.key} item={item} />
        ))}
      </ul>
      {manual.length > 0 && (
        <>
          <h3 className="px-5 pt-2 text-xs font-bold uppercase tracking-wide text-muted">Qoʻlda tekshiring</h3>
          <ul className="divide-y divide-line px-5 pt-1 pb-3">
            {manual.map((item) => (
              <ChecklistRow key={item.key} item={item} />
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function ChecklistRow({ item }: { item: ChecklistItem }) {
  const state = item.ok === null || item.manual ? "manual" : item.ok ? "ok" : "missing";
  const icon = {
    ok: <IconCheck className="size-4" />,
    missing: <IconX className="size-4" />,
    manual: <IconInfo className="size-4" />,
  }[state];
  const tone = {
    ok: "bg-success-soft text-success",
    missing: "bg-danger-soft text-danger",
    manual: "bg-surface-2 text-muted",
  }[state];
  const label = { ok: "Tayyor", missing: "Kerak", manual: "Qoʻlda" }[state];
  return (
    <li className="flex items-start gap-3 py-3">
      <span className={cn("mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-lg", tone)} aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-text">
          <span className="break-words">{item.label}</span>
          <span className={cn("text-xs font-semibold", state === "ok" ? "text-success" : state === "missing" ? "text-danger" : "text-muted")}>
            {label}
          </span>
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted">{item.hint}</p>
      </div>
    </li>
  );
}
