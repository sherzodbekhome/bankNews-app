"use client";

import { useId, useState } from "react";
import type { SettingItem, SettingValue } from "@/lib/admin/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { IconLock } from "../icons";
import { TagListInput, TimeListInput } from "../list-inputs";
import { Switch } from "../switch";

// Bitta sozlama qatori: chapda nom/izoh/manba, o'ngda boshqaruv elementi.
// Qiymat "draft" sifatida yuqoridagi guruh formasida saqlanadi; bu komponent faqat ko'rsatadi va o'zgartiradi.

export type SecretDraft = { mode: "keep" | "replace" | "clear"; value: string };
// undefined — o'zgarmagan; null — DB dan o'chirish (env/standartga qaytish)
export type FieldDraft = SettingValue | null | undefined;

const SOURCE_LABEL: Record<SettingItem["source"], string> = {
  db: "Panelda saqlangan",
  env: "Environment",
  default: "Standart",
};

// Ro'yxat qiymatlari uchun mijoz tomonidagi tekshiruv (backend ham tekshiradi — bu tezkor javob uchun)
const LIST_RULES: Record<string, { placeholder: string; validate: (item: string) => string | null }> = {
  admin_emails: {
    placeholder: "admin@example.com",
    validate: (v) => (/^[^@\s,]+@[^@\s,]+\.[^@\s,]+$/.test(v) ? null : `Pochta notoʻgʻri: ${v}`),
  },
  admin_telegram_ids: {
    placeholder: "123456789",
    validate: (v) => (/^\d{1,15}$/.test(v) ? null : `Telegram ID raqam boʻlishi kerak: ${v}`),
  },
  admin_uids: {
    placeholder: "Firebase UID",
    validate: (v) => (/^[A-Za-z0-9:_.-]{1,128}$/.test(v) ? null : `UID notoʻgʻri: ${v}`),
  },
  cors_origins: {
    placeholder: "https://banknews.uz",
    validate: (v) => (/^https?:\/\/[^\s/]+\/?$/.test(v) ? null : `Domen https://domen.uz koʻrinishida boʻlsin: ${v}`),
  },
};

export function asList(value: SettingValue | null | undefined): string[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value) return value.split(",").map((s) => s.trim()).filter(Boolean);
  return [];
}

export function SettingRow({
  item,
  draft,
  secret,
  onChange,
  onSecretChange,
}: {
  item: SettingItem;
  draft: FieldDraft;
  secret: SecretDraft;
  onChange: (value: FieldDraft) => void;
  onSecretChange: (value: SecretDraft) => void;
}) {
  const id = useId();
  const descriptionId = `${id}-desc`;
  const changed = item.type === "secret" ? secret.mode !== "keep" : draft !== undefined;

  return (
    <div className="grid gap-3 py-5 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-8">
      <div className="min-w-0">
        <label htmlFor={id} className="flex flex-wrap items-center gap-2 text-sm font-semibold text-text">
          {item.label}
          {changed && <span className="size-2 rounded-full bg-accent" title="Saqlanmagan oʻzgarish" aria-label="oʻzgartirilgan" />}
        </label>
        {item.description && (
          <p id={descriptionId} className="mt-1 text-xs leading-relaxed text-muted">
            {item.description}
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge tone={item.source === "db" ? "primary" : "neutral"}>{SOURCE_LABEL[item.source]}</Badge>
          {item.env_name && <Badge className="font-mono">{item.env_name}</Badge>}
          {item.public && <Badge tone="accent">Ochiq · saytda koʻrinadi</Badge>}
        </div>
      </div>
      <div className="min-w-0">
        {item.type === "secret" ? (
          <SecretControl id={id} item={item} draft={secret} onChange={onSecretChange} />
        ) : (
          <ValueControl id={id} item={item} draft={draft} onChange={onChange} describedBy={item.description ? descriptionId : undefined} />
        )}
      </div>
    </div>
  );
}

function ValueControl({
  id,
  item,
  draft,
  onChange,
  describedBy,
}: {
  id: string;
  item: SettingItem;
  draft: FieldDraft;
  onChange: (value: FieldDraft) => void;
  describedBy?: string;
}) {
  const resetting = draft === null;
  const current = draft === undefined || draft === null ? item.value : draft;
  // Qiymatni o'zgartirsa — draft; asl qiymatga qaytsa — undefined (o'zgarmagan)
  const update = (next: SettingValue) => onChange(same(next, item.value) ? undefined : next);
  const envList = item.type === "list" ? asList(item.env_value) : [];

  let control;
  switch (item.type) {
    case "bool":
      control = (
        <div className="flex items-center gap-3">
          <Switch id={id} checked={Boolean(current)} onChange={(v) => update(v)} label={item.label} describedBy={describedBy} disabled={resetting} />
          <span className="text-sm text-muted">{current ? "Yoqilgan" : "Oʻchirilgan"}</span>
        </div>
      );
      break;
    case "textarea":
      control = (
        <Textarea
          id={id}
          aria-describedby={describedBy}
          value={String(current ?? "")}
          onChange={(e) => update(e.target.value)}
          disabled={resetting}
          maxLength={2000}
          className="min-h-24"
        />
      );
      break;
    case "list": {
      const rule = LIST_RULES[item.key];
      const editable = asList(current).filter((v) => !envList.includes(v));
      control = (
        <>
          <TagListInput
            id={id}
            value={editable}
            locked={envList}
            onChange={(next) => update(next.filter((v) => !envList.includes(v)))}
            placeholder={rule?.placeholder ?? "Qiymat"}
            validate={rule?.validate}
            disabled={resetting}
          />
          {envList.length > 0 && (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-muted">
              <IconLock className="mt-px size-3.5 shrink-0" />
              <span>
                Qulfli qiymatlar environmentʼdan ({item.env_name}) — oʻzgartirib boʻlmaydi. Panel orqali faqat qoʻshimcha qiymat qoʻshiladi.
              </span>
            </p>
          )}
        </>
      );
      break;
    }
    case "time-list":
      control = <TimeListInput id={id} value={asList(current)} onChange={(next) => update(next)} disabled={resetting} />;
      break;
    default:
      control = (
        <Input
          id={id}
          aria-describedby={describedBy}
          value={String(current ?? "")}
          onChange={(e) => update(e.target.value)}
          disabled={resetting}
          maxLength={300}
        />
      );
  }

  const envText = item.type !== "list" && item.env_value !== undefined && item.env_value !== null && item.env_value !== "" ? String(item.env_value) : "";
  return (
    <div className="space-y-2">
      {control}
      {envText && (
        <p className="text-xs text-muted">
          {item.source === "env" ? (
            <>
              Hozirgi qiymat environmentʼdan ({item.env_name}). Bu yerda saqlasangiz — panel qiymati ustun turadi.
            </>
          ) : (
            <>
              Environmentʼdagi zaxira qiymat ({item.env_name}): <span className="font-mono break-all">{envText}</span>
            </>
          )}
        </p>
      )}
      {item.source === "db" && (
        <div className="flex flex-wrap items-center gap-2">
          {resetting ? (
            <>
              <span className="text-xs font-semibold text-warning">Saqlaganda panel qiymati oʻchadi ({item.env_name ? "environment" : "standart"} qiymatga qaytadi)</span>
              <Button variant="ghost" size="sm" onClick={() => onChange(undefined)}>
                Bekor
              </Button>
            </>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
              {item.env_name ? "Environment qiymatiga qaytarish" : "Standart qiymatga qaytarish"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function same(a: SettingValue | undefined | null, b: SettingValue | undefined | null): boolean {
  if (Array.isArray(a) || Array.isArray(b)) return asList(a).join("\n") === asList(b).join("\n");
  return (a ?? "") === (b ?? "");
}

// Sir: qiymat hech qachon ko'rsatilmaydi — faqat "o'rnatilgan ••••1234", almashtirish yoki o'chirish
function SecretControl({ id, item, draft, onChange }: { id: string; item: SettingItem; draft: SecretDraft; onChange: (value: SecretDraft) => void }) {
  const [reveal, setReveal] = useState(false);
  const fromEnv = item.source === "env";

  const status = item.is_set ? (
    <span className="inline-flex items-center gap-2 text-sm text-text">
      <span className="size-2 rounded-full bg-success" aria-hidden="true" />
      Oʻrnatilgan {item.last4 ? <span className="num font-mono">••••{item.last4}</span> : <span className="font-mono">••••</span>}
      {fromEnv && <span className="text-xs text-muted">(environmentʼdan)</span>}
    </span>
  ) : (
    <span className="inline-flex items-center gap-2 text-sm text-muted">
      <span className="size-2 rounded-full bg-muted/50" aria-hidden="true" />
      Oʻrnatilmagan
    </span>
  );

  if (draft.mode === "replace") {
    return (
      <div className="space-y-2">
        <div className="flex gap-2">
          <Input
            id={id}
            type={reveal ? "text" : "password"}
            autoComplete="new-password"
            spellCheck={false}
            value={draft.value}
            onChange={(e) => onChange({ mode: "replace", value: e.target.value })}
            placeholder="Yangi qiymatni kiriting"
            className="font-mono"
            autoFocus
          />
          <Button variant="outline" onClick={() => setReveal((v) => !v)} aria-pressed={reveal}>
            {reveal ? "Yashirish" : "Koʻrsatish"}
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted">Shifrlangan holda saqlanadi; keyin qayta koʻrsatilmaydi.</p>
          <Button variant="ghost" size="sm" onClick={() => onChange({ mode: "keep", value: "" })}>
            Bekor
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className={cn("flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2", draft.mode === "clear" ? "border-danger/40 bg-danger-soft" : "border-line bg-surface-2/60")}>
        {draft.mode === "clear" ? <span className="text-sm font-semibold text-danger">Saqlaganda oʻchiriladi</span> : status}
        <div className="flex gap-1">
          {draft.mode === "clear" ? (
            <Button variant="ghost" size="sm" onClick={() => onChange({ mode: "keep", value: "" })}>
              Bekor
            </Button>
          ) : (
            <>
              <Button id={id} variant="outline" size="sm" onClick={() => onChange({ mode: "replace", value: "" })}>
                {item.is_set ? "Almashtirish" : "Kiritish"}
              </Button>
              {item.is_set && !fromEnv && (
                <Button variant="ghost" size="sm" onClick={() => onChange({ mode: "clear", value: "" })}>
                  Oʻchirish
                </Button>
              )}
            </>
          )}
        </div>
      </div>
      {fromEnv && (
        <p className="text-xs text-muted">Environmentʼdagi qiymat ({item.env_name}) ishlatilmoqda. Bu yerda kiritilgan yangi qiymat ustun turadi.</p>
      )}
    </div>
  );
}
