"use client";

import { useCallback } from "react";
import { useSearchParams } from "next/navigation";

// Filtrlar va ochiq drawer URL da (?q=&platform=&uid=): sahifani yangilasa yoki havolani ulashsa holat saqlanadi.
// Statik eksportda dinamik segment yo'q — query param + history API (Next routerga integratsiyalangan).
// Eslatma: useSearchParams ishlatgan komponent <Suspense> ichida bo'lishi shart (statik build).

export type ParamPatch = Record<string, string | number | null | undefined>;

export function useUrlParams() {
  const params = useSearchParams();

  const update = useCallback((patch: ParamPatch, mode: "push" | "replace" = "replace") => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === undefined || value === "") next.delete(key);
      else next.set(key, String(value));
    }
    const search = next.toString();
    const url = search ? `?${search}` : window.location.pathname;
    if (mode === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }, []);

  return { params, update };
}

export function pageParam(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? page : 1;
}
