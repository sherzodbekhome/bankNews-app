"use client";

import { useMemo, useState } from "react";
import { adminApi } from "@/lib/admin/api";
import { errorText } from "@/lib/admin/errors";
import { fmtDate, fmtInt, fmtMoneyShort } from "@/lib/admin/format";
import { formatNumber } from "@/lib/format";
import type { BankProduct, ProductKind } from "@/lib/admin/types";
import { useAdminQuery } from "@/lib/admin/use-admin-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { Segmented } from "@/components/ui/segmented";
import { SortHeader, Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { ConfirmDialog } from "../confirm-dialog";
import { ErrorNotice } from "../error-notice";
import { IconCoins, IconEdit, IconPlus } from "../icons";
import { TableSkeleton } from "../table-skeleton";
import { ProductDialog } from "./product-dialog";

// Boshlang'ich (seed) qiymatlar shu izoh bilan keladi — admin tekshirmaguncha ogohlantiramiz
const UNVERIFIED = "Tekshirilmagan";

type SortKey = "bank" | "rate" | "as_of";

export function ProductsCard() {
  const toast = useToast();
  const products = useAdminQuery("bank-products", (signal) => adminApi.bankProducts(signal));
  const [kind, setKind] = useState<ProductKind>("deposit");
  const [showInactive, setShowInactive] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "rate", dir: "desc" });
  const [editing, setEditing] = useState<BankProduct | null>(null);
  const [creating, setCreating] = useState(false);
  const [toggling, setToggling] = useState<BankProduct | null>(null);
  const [busy, setBusy] = useState(false);

  const all = products.data?.items ?? products.lastData?.items;
  const rows = useMemo(() => {
    const list = (all ?? []).filter((p) => p.kind === kind && (showInactive || p.active));
    const factor = sort.dir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1; // nofaollar oxirida
      const x = a[sort.key] ?? "";
      const y = b[sort.key] ?? "";
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "uz")) * factor;
    });
  }, [all, kind, showInactive, sort]);

  const unverified = (all ?? []).filter((p) => p.active && p.note?.startsWith(UNVERIFIED)).length;
  const inactiveCount = (all ?? []).filter((p) => p.kind === kind && !p.active).length;

  const sortBy = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "bank" ? "asc" : "desc" }));

  const toggleActive = async () => {
    if (!toggling) return;
    setBusy(true);
    try {
      if (toggling.active) await adminApi.deleteBankProduct(toggling.id);
      else await adminApi.updateBankProduct(toggling.id, { active: true });
      toast(toggling.active ? "Mahsulot yashirildi" : "Mahsulot yana koʻrinadi", "success");
      setToggling(null);
      products.reload();
    } catch (error) {
      toast(errorText(error), "danger");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Depozit va kredit mahsulotlari"
        description="Saytdagi bank sahifalari va kalkulyator shu foizlardan foydalanadi."
        action={
          <Button size="sm" onClick={() => setCreating(true)}>
            <IconPlus className="size-4" /> Qoʻshish
          </Button>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
        <Segmented<ProductKind>
          label="Mahsulot turi"
          value={kind}
          onChange={(value) => {
            setKind(value);
            setSort({ key: "rate", dir: value === "deposit" ? "desc" : "asc" });
          }}
          options={[
            { value: "deposit", label: "Depozitlar" },
            { value: "credit", label: "Kreditlar" },
          ]}
        />
        <label className="inline-flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="size-4 accent-[var(--primary)]" />
          Yashirilganlarni ham koʻrsatish {inactiveCount > 0 && <span className="num">({inactiveCount})</span>}
        </label>
      </div>
      {unverified > 0 && (
        <Notice tone="warning" className="mx-5 mb-3">
          <b className="num">{fmtInt(unverified)}</b> ta mahsulot boshlangʻich (tekshirilmagan) qiymatda. Bank saytidan solishtirib, izohni yangilang.
        </Notice>
      )}

      {products.error ? <ErrorNotice error={products.error} onRetry={products.reload} className="mx-5 mb-4" /> : null}
      {products.loading && !all ? (
        <TableSkeleton rows={6} columns={6} />
      ) : all && rows.length === 0 ? (
        <EmptyState
          icon={<IconCoins className="size-8" />}
          title={kind === "deposit" ? "Depozit yoʻq" : "Kredit yoʻq"}
          description="«Qoʻshish» tugmasi bilan birinchi mahsulotni kiriting."
        />
      ) : all ? (
        <div className={cn("transition-opacity", products.refreshing && "opacity-60")}>
          <TableWrap className="relative">
            <Table className="min-w-[800px]">
              <caption className="sr-only">{kind === "deposit" ? "Depozitlar" : "Kreditlar"}</caption>
              <THead>
                <tr>
                  <SortHeader active={sort.key === "bank"} direction={sort.dir} onClick={() => sortBy("bank")}>
                    Bank
                  </SortHeader>
                  <SortHeader active={sort.key === "rate"} direction={sort.dir} onClick={() => sortBy("rate")} className="text-right">
                    Foiz
                  </SortHeader>
                  <TH>Summa</TH>
                  <TH>Muddat</TH>
                  <SortHeader active={sort.key === "as_of"} direction={sort.dir} onClick={() => sortBy("as_of")}>
                    Sana
                  </SortHeader>
                  <TH>Izoh</TH>
                  <TH>
                    <span className="sr-only">Amallar</span>
                  </TH>
                </tr>
              </THead>
              <TBody>
                {rows.map((product) => (
                  // Yashirilgan qator fon bilan ajratiladi: opacity-60 matn kontrastini 2.5–3.5:1 ga tushirardi (AA emas)
                  <TR key={product.id} className={cn(!product.active && "bg-surface-2/60")}>
                    <TD className="font-semibold text-text">
                      {/* "Faol" odatiy holat — faqat yashirilgani belgilanadi, alohida ustun shart emas */}
                      <span className="flex flex-wrap items-center gap-2">
                        {product.bank}
                        {!product.active && <Badge>Yashirilgan</Badge>}
                      </span>
                    </TD>
                    <TD className="num text-right font-semibold whitespace-nowrap">{formatNumber(product.rate, product.rate % 1 ? 2 : 0)}%</TD>
                    <TD className="num whitespace-nowrap text-muted">{amountRange(product)}</TD>
                    <TD className="num whitespace-nowrap text-muted">{product.term_months ? `${product.term_months} oy` : "—"}</TD>
                    <TD className="num whitespace-nowrap text-muted" title={product.updated_by ? `Oʻzgartirdi: ${product.updated_by}` : undefined}>
                      {fmtDate(product.as_of)}
                    </TD>
                    <TD className="max-w-64">
                      {product.note?.startsWith(UNVERIFIED) ? (
                        <Badge tone="warning">Tekshirilmagan</Badge>
                      ) : (
                        <span className="line-clamp-2 text-xs text-muted">{product.note || "—"}</span>
                      )}
                    </TD>
                    <TD className="text-right whitespace-nowrap">
                      <Button variant="ghost" size="sm" onClick={() => setEditing(product)} aria-label={`${product.bank}: tahrirlash`}>
                        <IconEdit className="size-4" />
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setToggling(product)}>
                        {product.active ? "Yashirish" : "Tiklash"}
                      </Button>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        </div>
      ) : null}

      <ProductDialog
        open={creating || editing !== null}
        product={editing}
        defaultKind={kind}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onSaved={products.reload}
      />
      <ConfirmDialog
        open={toggling !== null}
        title={toggling?.active ? "Mahsulotni yashirish" : "Mahsulotni tiklash"}
        confirmLabel={toggling?.active ? "Ha, yashirish" : "Ha, tiklash"}
        tone={toggling?.active ? "danger" : "primary"}
        busy={busy}
        onConfirm={() => void toggleActive()}
        onClose={() => setToggling(null)}
      >
        <p>
          <b>{toggling?.bank}</b> ({toggling?.kind === "deposit" ? "depozit" : "kredit"}, {toggling ? formatNumber(toggling.rate, 2) : ""}%){" "}
          {toggling?.active ? "saytda koʻrinmay qoladi. Maʼlumot oʻchmaydi — keyin tiklash mumkin." : "yana saytda koʻrinadi."}
        </p>
      </ConfirmDialog>
    </Card>
  );
}

function amountRange(product: BankProduct): string {
  const min = product.min_amount;
  const max = product.max_amount;
  const unit = product.currency === "UZS" ? "soʻm" : product.currency;
  if (min == null && max == null) return "—";
  if (min != null && max != null) return `${fmtMoneyShort(min)} – ${fmtMoneyShort(max)} ${unit}`;
  if (min != null) return `${fmtMoneyShort(min)} ${unit} dan`;
  return `${fmtMoneyShort(max)} ${unit} gacha`;
}
