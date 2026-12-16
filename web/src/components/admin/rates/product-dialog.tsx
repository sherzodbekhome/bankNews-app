"use client";

import { useState, type FormEvent } from "react";
import { adminApi } from "@/lib/admin/api";
import { errorText } from "@/lib/admin/errors";
import type { BankProduct, BankProductInput, ProductKind } from "@/lib/admin/types";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { Switch } from "../switch";

// Depozit/kredit mahsuloti: yaratish yoki tahrirlash. Validatsiya backend bilan bir xil
// (bank 2–60 belgi, foiz 0–100, muddat 1–600 oy, min ≤ max) — xato serverga bormasdan ko'rinsin.

type Draft = {
  bank: string;
  kind: ProductKind;
  rate: string;
  min_amount: string;
  max_amount: string;
  term_months: string;
  currency: string;
  as_of: string;
  note: string;
  active: boolean;
};
type Errors = Partial<Record<keyof Draft, string>>;

const MAX_AMOUNT = 1e13;

function toDraft(product: BankProduct | null, kind: ProductKind): Draft {
  return {
    bank: product?.bank ?? "",
    kind: product?.kind ?? kind,
    rate: product ? String(product.rate) : "",
    min_amount: product?.min_amount != null ? String(product.min_amount) : "",
    max_amount: product?.max_amount != null ? String(product.max_amount) : "",
    term_months: product?.term_months != null ? String(product.term_months) : "",
    currency: product?.currency ?? "UZS",
    as_of: product?.as_of ?? "",
    note: product?.note ?? "",
    active: product?.active ?? true,
  };
}

// "500 000" / "12,5" → son; bo'sh → null
function parseNumber(value: string): number | null {
  const clean = value.replace(/[\s ]/g, "").replace(",", ".");
  if (!clean) return null;
  const number = Number(clean);
  return Number.isFinite(number) ? number : NaN;
}

function validate(d: Draft): { errors: Errors; input: BankProductInput | null } {
  const errors: Errors = {};
  const bank = d.bank.trim();
  if (bank.length < 2 || bank.length > 60) errors.bank = "Bank nomi 2–60 belgi boʻlsin.";
  const rate = parseNumber(d.rate);
  if (rate === null || Number.isNaN(rate) || rate < 0 || rate > 100) errors.rate = "Foiz 0 dan 100 gacha.";
  const min = parseNumber(d.min_amount);
  const max = parseNumber(d.max_amount);
  if (Number.isNaN(min) || (min !== null && (min < 0 || min > MAX_AMOUNT))) errors.min_amount = "Notoʻgʻri summa.";
  if (Number.isNaN(max) || (max !== null && (max < 0 || max > MAX_AMOUNT))) errors.max_amount = "Notoʻgʻri summa.";
  if (!errors.min_amount && !errors.max_amount && min !== null && max !== null && min > max) errors.max_amount = "Maksimal summa minimaldan kichik.";
  const term = parseNumber(d.term_months);
  if (Number.isNaN(term) || (term !== null && (!Number.isInteger(term) || term < 1 || term > 600))) errors.term_months = "1–600 oy, butun son.";
  const currency = d.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) errors.currency = "3 harfli kod (UZS, USD).";
  if (d.note.length > 300) errors.note = "300 belgidan oshmasin.";
  if (Object.keys(errors).length) return { errors, input: null };
  return {
    errors,
    input: {
      bank,
      kind: d.kind,
      rate: rate as number,
      min_amount: min,
      max_amount: max,
      term_months: term,
      currency,
      as_of: d.as_of || null,
      note: d.note.trim() || null,
      active: d.active,
    },
  };
}

// Tahrirlashda faqat o'zgargan maydonlar yuboriladi (PUT qisman)
function changedFields(product: BankProduct, input: BankProductInput): Partial<BankProductInput> {
  const patch: Partial<BankProductInput> = {};
  (Object.keys(input) as (keyof BankProductInput)[]).forEach((key) => {
    const before = product[key as keyof BankProduct] ?? null;
    const after = input[key] ?? null;
    if (before !== after) (patch as Record<string, unknown>)[key] = after;
  });
  return patch;
}

export function ProductDialog({
  open,
  product,
  defaultKind,
  onClose,
  onSaved,
}: {
  open: boolean;
  product: BankProduct | null; // null — yangi
  defaultKind: ProductKind;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={product ? `${product.bank} — tahrirlash` : "Yangi mahsulot"}>
      {/* key: har ochilishda forma tanlangan mahsulot qiymatlari bilan boshlanadi */}
      {open && <ProductForm key={product?.id ?? `new-${defaultKind}`} product={product} defaultKind={defaultKind} onClose={onClose} onSaved={onSaved} />}
    </Dialog>
  );
}

function ProductForm({
  product,
  defaultKind,
  onClose,
  onSaved,
}: {
  product: BankProduct | null;
  defaultKind: ProductKind;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(() => toDraft(product, defaultKind));
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const { errors: found, input } = validate(draft);
    setErrors(found);
    if (!input) return;
    setBusy(true);
    try {
      if (product) {
        const patch = changedFields(product, input);
        if (Object.keys(patch).length === 0) {
          onClose();
          return;
        }
        await adminApi.updateBankProduct(product.id, patch);
        toast("Mahsulot yangilandi", "success");
      } else {
        await adminApi.createBankProduct(input);
        toast("Mahsulot qoʻshildi", "success");
      }
      onSaved();
      onClose();
    } catch (error) {
      toast(errorText(error), "danger");
    } finally {
      setBusy(false);
    }
  };

  const isDeposit = draft.kind === "deposit";
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Bank" error={errors.bank} className="sm:col-span-2">
          {(props) => <Input {...props} value={draft.bank} onChange={(e) => set("bank", e.target.value)} maxLength={60} autoFocus />}
        </Field>
        <Field label="Turi">
          {(props) => (
            <Select {...props} value={draft.kind} onChange={(e) => set("kind", e.target.value as ProductKind)}>
              <option value="deposit">Depozit</option>
              <option value="credit">Kredit</option>
            </Select>
          )}
        </Field>
        <Field label="Yillik foiz, %" error={errors.rate}>
          {(props) => <Input {...props} inputMode="decimal" value={draft.rate} onChange={(e) => set("rate", e.target.value)} placeholder="24.5" />}
        </Field>
        <Field label={isDeposit ? "Minimal summa" : "Minimal kredit"} error={errors.min_amount} hint="Ixtiyoriy">
          {(props) => <Input {...props} inputMode="decimal" value={draft.min_amount} onChange={(e) => set("min_amount", e.target.value)} placeholder="500 000" />}
        </Field>
        <Field label={isDeposit ? "Maksimal summa" : "Maksimal kredit"} error={errors.max_amount} hint="Ixtiyoriy">
          {(props) => <Input {...props} inputMode="decimal" value={draft.max_amount} onChange={(e) => set("max_amount", e.target.value)} placeholder="200 000 000" />}
        </Field>
        <Field label="Muddat, oy" error={errors.term_months} hint="Ixtiyoriy">
          {(props) => <Input {...props} inputMode="numeric" value={draft.term_months} onChange={(e) => set("term_months", e.target.value)} placeholder="12" />}
        </Field>
        <Field label="Valyuta" error={errors.currency}>
          {(props) => <Input {...props} value={draft.currency} onChange={(e) => set("currency", e.target.value.toUpperCase())} maxLength={3} />}
        </Field>
        <Field label="Maʼlumot sanasi" hint="Boʻsh qolsa — bugun">
          {(props) => <Input {...props} type="date" value={draft.as_of} onChange={(e) => set("as_of", e.target.value)} />}
        </Field>
        {product && (
          <div className="flex items-center justify-between gap-3 self-end rounded-xl border border-line px-3 py-2.5">
            <span className="text-sm font-semibold">
              {draft.active ? "Saytda koʻrinadi" : "Yashirilgan"}
            </span>
            <Switch checked={draft.active} onChange={(value) => set("active", value)} label="Faol (saytda koʻrinadi)" />
          </div>
        )}
        <Field label="Izoh" error={errors.note} hint="Masalan: «Onlayn ochilganda», «Tekshirildi 15.12»" className="sm:col-span-2">
          {(props) => <Textarea {...props} value={draft.note} onChange={(e) => set("note", e.target.value)} maxLength={300} className="min-h-20" />}
        </Field>
      </div>
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button variant="ghost" onClick={onClose} disabled={busy}>
          Bekor qilish
        </Button>
        <Button type="submit" loading={busy}>
          {product ? "Saqlash" : "Qoʻshish"}
        </Button>
      </div>
    </form>
  );
}
