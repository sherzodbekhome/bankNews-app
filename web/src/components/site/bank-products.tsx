"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/i18n-provider";
import { fill } from "@/i18n/fill";
import { formatNumber, formatPercent } from "@/lib/format";
import { formatStamp } from "@/lib/rates/dates";
import { useBankProducts, type BankProduct } from "@/lib/rates/bank-products";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";

function ProductTable({ title, items }: { title: string; items: BankProduct[] }) {
  const { dict } = useI18n();
  const t = dict.bankPage;
  const amount = (value: number | null) => (value ? `${formatNumber(value)} ${dict.common.sum}` : "—");
  return (
    <div>
      <h3 className="px-5 text-sm font-semibold text-text">{title}</h3>
      <TableWrap className="relative mt-2">
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              <TH className="text-right">{t.rate}</TH>
              <TH className="text-right">{t.minAmount}</TH>
              <TH className="text-right">{t.maxAmount}</TH>
              <TH className="text-right">{t.term}</TH>
              <TH>{t.asOf}</TH>
            </TR>
          </THead>
          <TBody>
            {items.map((item) => (
              <TR key={item.id}>
                <TD className="num text-right text-base font-bold text-text">{formatPercent(item.rate, 1, false)}</TD>
                <TD className="num text-right whitespace-nowrap">{amount(item.min_amount)}</TD>
                <TD className="num text-right whitespace-nowrap">{amount(item.max_amount)}</TD>
                <TD className="num text-right whitespace-nowrap">{item.term_months ? fill(t.months, { n: item.term_months }) : "—"}</TD>
                <TD className="num whitespace-nowrap text-muted">
                  {formatStamp(item.as_of)}
                  {item.note && <span className="block max-w-56 truncate text-xs" title={item.note}>{item.note}</span>}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </TableWrap>
    </div>
  );
}

// Depozit va kreditlar (admin panelda kiritiladi). Eski server 404 qaytaradi, baza yo'q bo'lsa 503 — sahifa baribir ishlaydi.
export function BankProducts({ slug }: { slug: string }) {
  const { dict, lang } = useI18n();
  const t = dict.bankPage;
  const { status, items } = useBankProducts();
  const own = items.filter((item) => item.slug === slug);
  const deposits = own.filter((item) => item.kind === "deposit");
  const credits = own.filter((item) => item.kind === "credit");

  return (
    <Card>
      <CardHeader
        title={t.productsTitle}
        description={t.productsDesc}
        action={
          <Link href={`/${lang}/kalkulyator/#depozit`} className={buttonClasses("outline", "sm")}>
            {t.calcLink}
          </Link>
        }
      />
      {status === "loading" && (
        <CardBody className="flex flex-col gap-2">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
        </CardBody>
      )}
      {status === "error" && (
        <CardBody>
          <Notice tone="info">{t.productsUnavailable}</Notice>
        </CardBody>
      )}
      {status === "ready" && own.length === 0 && <EmptyState title={t.productsEmpty} className="py-8" />}
      {status === "ready" && own.length > 0 && (
        <div className="flex flex-col gap-6 pt-4 pb-3">
          {deposits.length > 0 && <ProductTable title={t.deposits} items={deposits} />}
          {credits.length > 0 && <ProductTable title={t.credits} items={credits} />}
        </div>
      )}
    </Card>
  );
}
