// GET /api/ai/analyze javobi (backend/backend/ai_handler.py)
export type AnalysisPayload = {
  analysis?: string;
  signals?: { buy?: string; sell?: string; hold?: string };
  ts?: number;
  source?: "ai" | "data";
  metrics?: {
    usd_cbu?: number | null;
    trend_7d_pct?: number | null;
    avg_spread?: number | null;
    avg_spread_pct?: number | null;
    data_updated?: string | null;
  };
};

export type SignalLevel = "strong" | "moderate" | "weak";

// Server signalni "🟢 Kuchli" ko'rinishida (o'zbekcha) beradi — darajani belgidan olamiz, matnni lug'atdan
export function signalLevel(value: string | undefined): SignalLevel | null {
  if (!value) return null;
  if (value.includes("🟢")) return "strong";
  if (value.includes("🟡")) return "moderate";
  if (value.includes("🔴")) return "weak";
  return null;
}

// Matn paragraflari "\n" bilan ajratilgan; bo'sh qatorlar tashlanadi
export function analysisParagraphs(text: string | undefined): string[] {
  return (text ?? "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}
