"use client";

import { useI18n } from "@/i18n/i18n-provider";
import { compareDeposits } from "@/lib/calc/deposit";
import { compareLoans } from "@/lib/calc/loan";
import { formatNumber, formatPercent } from "@/lib/format";
import { useBankProducts } from "@/lib/rates/bank-products";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { BankLink } from "../bank-link";

const LIMIT = 10;

// Kiritilgan summa/muddat bo'yicha banklar stavkalarini solishtirish (stavkalar admin panelda yangilanadi).
// Server javob bermasa (eski build, baza yo'q) — blok jim yashiriladi emas, qisqa izoh ko'rsatiladi.
export function RateCompare({
  kind,
  amount,
  months,
  capitalize = true,
}: {
  kind: "deposit" | "credit";
  amount: number;
  months: number;
  capitalize?: boolean;
}) {
  const { dict } = useI18n();
  const t = dict.calc;
  const { status, items } = useBankProducts();
  const own = items.filter((item) => item.kind === kind && item.currency === "UZS");
  const title = kind === "deposit" ? t.compareDeposits : t.compareCredits;

  let body;
  if (status === "loading") {
    body = (
      <div className="flex flex-col gap-2 px-5 pb-5">
        <Skeleton className="h-9" />
        <Skeleton className="h-9" />
        <Skeleton className="h-9" />
      </div>
    );
  } else if (status === "error" || own.length === 0) {
    body = <p className="px-5 pb-5 text-sm text-muted">{t.compareEmpty}</p>;
  } else if (kind === "deposit") {
    const rows = compareDeposits(amount, months, own.map((item) => ({ ...item, min: item.min_amount })), capitalize).slice(0, LIMIT);
    body = (
      <TableWrap className="relative">
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              <TH>{dict.common.bank}</TH>
              <TH className="text-right">{dict.bankPage.rate}</TH>
              <TH className="text-right">{t.deposit.profit}</TH>
              <TH className="text-right">{t.deposit.total}</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((row) => (
              <TR key={row.id}>
                <TD className="font-medium">
                  <BankLink name={row.bank} className="text-text hover:underline" />
                  {!row.minOk && (
                    <span className="mt-1 block">
                      <Badge tone="warning">{t.minNotMet}</Badge>
                    </span>
                  )}
                </TD>
                <TD className="num text-right">{formatPercent(row.rate, 1, false)}</TD>
                <TD className="num text-right font-semibold text-success">+{formatNumber(row.profit)}</TD>
                <TD className="num text-right">{formatNumber(row.total)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </TableWrap>
    );
  } else {
    const rows = compareLoans(amount, months, own.map((item) => ({ ...item, max: item.max_amount }))).slice(0, LIMIT);
    body = rows.length ? (
      <TableWrap className="relative">
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              <TH>{dict.common.bank}</TH>
              <TH className="text-right">{dict.bankPage.rate}</TH>
              <TH className="text-right">{t.credit.monthly}</TH>
              <TH className="text-right">{t.credit.overpay}</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((row) => (
              <TR key={row.id}>
                <TD className="font-medium">
                  <BankLink name={row.bank} className="text-text hover:underline" />
                </TD>
                <TD className="num text-right">{formatPercent(row.rate, 1, false)}</TD>
                <TD className="num text-right font-semibold text-text">{formatNumber(row.monthly)}</TD>
                <TD className="num text-right">{formatNumber(row.overpay)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </TableWrap>
    ) : (
      <p className="px-5 pb-5 text-sm text-muted">{t.overLimit}</p>
    );
  }

  return (
    <section className="rounded-2xl border border-line bg-surface shadow-card" aria-label={title}>
      <div className="px-5 pt-5 pb-3">
        <h3 className="text-base font-bold text-text">{title}</h3>
        <p className="mt-1 text-sm text-muted">{t.compareDesc}</p>
      </div>
      <div className="pb-2">{body}</div>
    </section>
  );
}
