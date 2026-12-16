"use client";

import { PageHeader } from "../page-header";
import { DataHealthCard } from "./data-health-card";
import { ManualRatesCard } from "./manual-rates-card";
import { ProductsCard } from "./products-card";

export function RatesScreen() {
  return (
    <>
      <PageHeader
        title="Kurslar va mahsulotlar"
        description="Kurslar manbasi holati, bank depozit/kredit foizlari va qoʻlda kiritiladigan kurslar."
      />
      <div className="space-y-6">
        <DataHealthCard />
        <ProductsCard />
        <ManualRatesCard />
      </div>
    </>
  );
}
