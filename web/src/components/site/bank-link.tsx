"use client";

import Link from "next/link";
import { useLang } from "@/i18n/i18n-provider";
import { useMarket } from "./market-provider";

// Bank nomi: sahifasi bo'lsa havola, bo'lmasa (yangi qo'shilgan bank) oddiy matn
export function BankLink({ name, className }: { name: string; className?: string }) {
  const lang = useLang();
  const { bankPath } = useMarket();
  const path = bankPath(name);
  if (!path) return <span className={className}>{name}</span>;
  return (
    <Link href={`/${lang}${path}`} className={className}>
      {name}
    </Link>
  );
}
