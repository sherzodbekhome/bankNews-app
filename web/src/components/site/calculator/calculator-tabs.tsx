"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useDict } from "@/i18n/i18n-provider";
import { Card, CardBody } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { Converter } from "../converter";
import { CreditCalculator } from "./credit-calculator";
import { DepositCalculator } from "./deposit-calculator";
import { SalaryCalculator } from "./salary-calculator";

const TABS = ["konvertor", "kredit", "depozit", "maosh"] as const;
type Tab = (typeof TABS)[number];

// Tanlangan kalkulyator URL "#kredit" da saqlanadi: havolani ulashsa yoki bosh sahifadan kelsa o'sha ochiladi
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("hashchange", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("hashchange", listener);
  };
}

function readTab(): Tab {
  const hash = window.location.hash.replace("#", "");
  return (TABS as readonly string[]).includes(hash) ? (hash as Tab) : "konvertor";
}

export function CalculatorTabs() {
  const dict = useDict();
  const t = dict.calc;
  const tab = useSyncExternalStore(subscribe, readTab, () => "konvertor" as Tab);
  const select = useCallback((next: Tab) => {
    // replaceState — tab almashishi brauzer tarixini to'ldirmasin
    window.history.replaceState(null, "", `#${next}`);
    listeners.forEach((listener) => listener());
  }, []);

  const labels: Record<Tab, string> = {
    konvertor: t.tabConverter,
    kredit: t.tabCredit,
    depozit: t.tabDeposit,
    maosh: t.tabSalary,
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="overflow-x-auto">
        <Segmented<Tab> label={t.tabsLabel} value={tab} onChange={select} options={TABS.map((value) => ({ value, label: labels[value] }))} />
      </div>
      <div role="tabpanel" aria-label={labels[tab]}>
        {tab === "konvertor" && (
          <Card className="max-w-xl">
            <CardBody>
              <Converter />
            </CardBody>
          </Card>
        )}
        {tab === "kredit" && <CreditCalculator />}
        {tab === "depozit" && <DepositCalculator />}
        {tab === "maosh" && <SalaryCalculator />}
      </div>
    </div>
  );
}
