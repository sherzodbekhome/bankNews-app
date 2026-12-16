"use client";

import { useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { IconLock, IconPlus, IconX } from "./icons";

// Ro'yxat qiymatlari uchun "chip" maydonlari: vaqtlar (09:00, 15:00) va matnlar (pochta, ID, domen).
// Har chipda o'chirish tugmasi (aria-label bilan), yangi qiymat Enter yoki "Qo'shish" bilan.

function Chip({ text, onRemove, locked }: { text: string; onRemove?: () => void; locked?: boolean }) {
  return (
    <li
      className={cn(
        "inline-flex items-center gap-1 rounded-lg border py-1 pr-1 pl-2.5 text-sm",
        locked ? "border-dashed border-line bg-surface-2 text-muted" : "border-line bg-surface text-text",
      )}
    >
      {locked && <IconLock className="size-3.5" />}
      <span className="num break-all">{text}</span>
      {onRemove && !locked ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`${text} ni olib tashlash`}
          className="inline-flex size-6 items-center justify-center rounded-md text-muted hover:bg-danger-soft hover:text-danger"
        >
          <IconX className="size-3.5" />
        </button>
      ) : (
        <span className="w-1" />
      )}
    </li>
  );
}

export function TimeListInput({
  value,
  onChange,
  id,
  max = 12,
  disabled,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  id?: string;
  max?: number;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const sorted = [...value].sort();
  const add = () => {
    if (!/^\d{2}:\d{2}$/.test(draft) || value.includes(draft) || value.length >= max) return;
    onChange([...value, draft].sort());
    setDraft("");
  };
  return (
    <div className="space-y-2">
      {sorted.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Tanlangan vaqtlar">
          {sorted.map((time) => (
            <Chip key={time} text={time} onRemove={disabled ? undefined : () => onChange(value.filter((t) => t !== time))} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Vaqt tanlanmagan.</p>
      )}
      {!disabled && (
        <div className="flex max-w-xs gap-2">
          <Input id={id} type="time" value={draft} onChange={(e) => setDraft(e.target.value)} className="h-10" aria-label="Yangi vaqt" />
          <Button variant="outline" onClick={add} disabled={!draft || value.includes(draft) || value.length >= max}>
            <IconPlus className="size-4" /> Qoʻshish
          </Button>
        </div>
      )}
    </div>
  );
}

export function TagListInput({
  value,
  onChange,
  id,
  locked = [],
  placeholder,
  validate,
  disabled,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  id?: string;
  locked?: string[]; // environment'dan keladigan, o'chirib bo'lmaydigan qiymatlar
  placeholder?: string;
  validate?: (item: string) => string | null; // xato matni yoki null
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const editable = value.filter((item) => !locked.includes(item));

  const add = () => {
    const items = draft
      .split(/[,\s]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (!items.length) return;
    for (const item of items) {
      const problem = validate?.(item);
      if (problem) return setError(problem);
    }
    setError("");
    onChange([...new Set([...value, ...items])]);
    setDraft("");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      add();
    }
  };

  return (
    <div className="space-y-2">
      {locked.length + editable.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {locked.map((item) => (
            <Chip key={`env-${item}`} text={item} locked />
          ))}
          {editable.map((item) => (
            <Chip key={item} text={item} onRemove={disabled ? undefined : () => onChange(value.filter((v) => v !== item))} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Roʻyxat boʻsh.</p>
      )}
      {!disabled && (
        <div className="flex gap-2">
          <Input
            id={id}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setError("");
            }}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            aria-invalid={error ? true : undefined}
            className="h-10"
          />
          <Button variant="outline" onClick={add} disabled={!draft.trim()}>
            <IconPlus className="size-4" /> Qoʻshish
          </Button>
        </div>
      )}
      {error && (
        <p className="text-xs text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
