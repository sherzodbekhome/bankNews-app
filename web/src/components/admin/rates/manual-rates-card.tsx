"use client";

import { useState, type FormEvent } from "react";
import { adminApi } from "@/lib/admin/api";
import { errorText } from "@/lib/admin/errors";
import { fmtDateTime } from "@/lib/admin/format";
import { CURRENCIES } from "@/lib/config";
import { formatRate } from "@/lib/format";
import type { ManualRate } from "@/lib/admin/types";
import { useAdminQuery } from "@/lib/admin/use-admin-query";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { ErrorNotice } from "../error-notice";
import { TableSkeleton } from "../table-skeleton";

// Qo'lda kurs: bot /admin paneli bilan bir xil jadval — "Kanalga post" shu kursni ishlatadi

function parseRate(value: string): number {
  return Number(value.replace(/[\s ]/g, "").replace(",", "."));
}

export function ManualRatesCard() {
  const toast = useToast();
  const rates = useAdminQuery("manual-rates", (signal) => adminApi.rates(signal));
  const items = rates.data?.items ?? rates.lastData?.items;
  const [currency, setCurrency] = useState<string>(CURRENCIES[0]);
  const [buy, setBuy] = useState("");
  const [sell, setSell] = useState("");
  const [error, setError] = useState<Partial<Record<"buy" | "sell", string>>>({});
  const [busy, setBusy] = useState(false);

  // Valyuta tanlanganda mavjud kurs formaga qo'yiladi — faqat o'zgartirish qoladi
  const pick = (code: string, list: ManualRate[] | undefined) => {
    setCurrency(code);
    const current = list?.find((r) => r.currency === code);
    setBuy(current ? String(current.buy) : "");
    setSell(current ? String(current.sell) : "");
    setError({});
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const b = parseRate(buy);
    const s = parseRate(sell);
    const found: typeof error = {};
    if (!(b > 0)) found.buy = "Musbat son kiriting.";
    if (!(s > 0)) found.sell = "Musbat son kiriting.";
    else if (b > 0 && s < b) found.sell = "Sotish narxi olishdan past boʻlmasin.";
    setError(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      await adminApi.setRate(currency, b, s);
      toast(`${currency} kursi saqlandi`, "success");
      rates.reload();
    } catch (caught) {
      toast(errorText(caught), "danger");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader title="Qoʻlda kiritilgan kurslar" description="Bot «/admin» paneli bilan bir xil: kanal postlari va bot shu kursni koʻrsatadi." />
      <CardBody className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={submit} noValidate className="space-y-4">
          <Field label="Valyuta">
            {(props) => (
              <Select {...props} value={currency} onChange={(e) => pick(e.target.value, items)}>
                {CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Olish (soʻm)" error={error.buy}>
              {(props) => <Input {...props} inputMode="decimal" value={buy} onChange={(e) => setBuy(e.target.value)} placeholder="12 150" />}
            </Field>
            <Field label="Sotish (soʻm)" error={error.sell}>
              {(props) => <Input {...props} inputMode="decimal" value={sell} onChange={(e) => setSell(e.target.value)} placeholder="12 250" />}
            </Field>
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={busy}>
              Saqlash
            </Button>
          </div>
        </form>

        <div className="min-w-0">
          {rates.error ? <ErrorNotice error={rates.error} onRetry={rates.reload} /> : null}
          {rates.loading && !items ? (
            <TableSkeleton rows={3} columns={3} />
          ) : items && items.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">Hali qoʻlda kurs kiritilmagan.</p>
          ) : items ? (
            <TableWrap className="relative rounded-xl border border-line">
              <Table>
                <caption className="sr-only">Qoʻlda kiritilgan kurslar</caption>
                <THead>
                  <tr>
                    <TH>Valyuta</TH>
                    <TH className="text-right">Olish</TH>
                    <TH className="text-right">Sotish</TH>
                    <TH>Yangilangan</TH>
                  </tr>
                </THead>
                <TBody>
                  {items.map((rate) => (
                    <TR key={rate.currency} className="cursor-pointer" onClick={() => pick(rate.currency, items)} title="Formaga qoʻyish">
                      <TD className="font-semibold">{rate.currency}</TD>
                      <TD className="num text-right">{formatRate(rate.buy)}</TD>
                      <TD className="num text-right">{formatRate(rate.sell)}</TD>
                      <TD className="num whitespace-nowrap text-muted">{fmtDateTime(rate.updated_at)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
          ) : null}
        </div>
      </CardBody>
    </Card>
  );
}
