// Mobil ilova (frontend/app.js "PORTFEL") bilan bir xil yozuv: {id, sym, amt, buyPrice}.
// Ikkalasi bitta /api/user/portfolio ni ishlatadi — shakl o'zgarsa ilovadagi portfel buziladi.
export type PortfolioItem = { id: number; sym: string; amt: number; buyPrice: number };

export const MAX_PORTFOLIO_ITEMS = 200; // backend MAX_PORTFOLIO_ITEMS bilan bir xil

// Server yoki eski versiyadan kelgan noto'g'ri yozuvlar sahifani buzmasin (ilovadagi _sanitizePortfolio bilan bir xil)
export function sanitizePortfolio(raw: unknown, now = Date.now()): PortfolioItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, index) => {
      const value = (item ?? {}) as Record<string, unknown>;
      const id = Number(value.id);
      return {
        id: value.id !== undefined && value.id !== null && Number.isFinite(id) ? id : now + index,
        sym: String(value.sym ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10),
        amt: Number(value.amt) || 0,
        buyPrice: Number(value.buyPrice) || 0,
      };
    })
    .filter((item) => item.sym && item.amt > 0);
}
