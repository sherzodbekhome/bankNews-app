import { cn } from "@/lib/cn";
import { PLATFORMS, type Platform } from "@/lib/admin/types";

// 4 platformaning nomi va rangi — kartalar, grafik, nishonlar va jadvallarda BIR XIL.
// Ranglar dataviz mos-yozuv palitrasining 1–4 slotlari (ko'k, to'q sariq, firuza, sariq):
// validator bilan tekshirilgan — yorug' (#ffffff) va qorong'i (#0f1c2e) fonda qo'shni juftlar CVD ΔE ≥ 11.
// Yorug' mavzuda 3 tasi fonga nisbatan 3:1 dan past — shuning uchun rang hech qachon yolg'iz emas:
// yonida doim nom yoziladi, grafikda legend + chiziq oxiri yorlig'i + jadval ko'rinishi bor.

export const PLATFORM_META: Record<Platform, { label: string; short: string; hint: string; cssVar: string }> = {
  web: { label: "Veb-sayt", short: "Sayt", hint: "Brauzer orqali sayt", cssVar: "--pf-web" },
  tg_bot: { label: "Telegram bot", short: "Bot", hint: "Botga yozganlar", cssVar: "--pf-bot" },
  tg_miniapp: { label: "Telegram Mini App", short: "Mini App", hint: "Telegram ichidagi ilova", cssVar: "--pf-miniapp" },
  mobile: { label: "Mobil ilova", short: "Mobil", hint: "Telefon brauzeri yoki PWA", cssVar: "--pf-mobile" },
};

// Admin ildiz elementiga qo'yiladi: qorong'i mavzuda o'sha tuslarning qorong'i fon uchun pog'onasi
export const PLATFORM_COLOR_VARS =
  "[--pf-web:#257de0] [--pf-bot:#f47230] [--pf-miniapp:#00b894] [--pf-mobile:#f2a600] " +
  "dark:[--pf-web:#338ced] dark:[--pf-bot:#e76624] dark:[--pf-miniapp:#00a888] dark:[--pf-mobile:#d28e05]";

export function platformColor(platform: Platform): string {
  return `var(${PLATFORM_META[platform].cssVar})`;
}

export function isPlatform(value: unknown): value is Platform {
  return typeof value === "string" && (PLATFORMS as readonly string[]).includes(value);
}

// Rang belgisi: "dot" — nishon/ro'yxat, "line" — chiziqli grafik legendasi
export function PlatformKey({ platform, shape = "dot", className }: { platform: Platform; shape?: "dot" | "line"; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block shrink-0", shape === "dot" ? "size-2.5 rounded-full" : "h-0.5 w-3.5 rounded-full", className)}
      style={{ backgroundColor: platformColor(platform) }}
    />
  );
}

// Nishon: rang nuqtasi + nom (matn rangi — oddiy matn tokeni, seriya rangi emas)
export function PlatformBadge({ platform, short = false, className }: { platform: Platform; short?: boolean; className?: string }) {
  const meta = PLATFORM_META[platform];
  return (
    <span
      title={meta.label}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2 py-0.5 text-xs font-medium whitespace-nowrap text-text",
        className,
      )}
    >
      <PlatformKey platform={platform} />
      {short ? meta.short : meta.label}
    </span>
  );
}

export function PlatformList({ platforms, short = true, wrap = false }: { platforms: Platform[]; short?: boolean; wrap?: boolean }) {
  if (!platforms.length) return <span className="text-sm text-muted">—</span>;
  return (
    <span className={cn("flex gap-1", wrap && "flex-wrap")}>
      {PLATFORMS.filter((p) => platforms.includes(p)).map((p) => (
        <PlatformBadge key={p} platform={p} short={short} />
      ))}
    </span>
  );
}
