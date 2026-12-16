import { cn } from "@/lib/cn";

// Bayroq rasmlari o'rniga valyuta belgisi: Windows emoji-bayroqlarni ko'rsatmaydi, rasm esa qo'shimcha so'rov
const SYMBOLS: Record<string, string> = {
  USD: "$",
  EUR: "€",
  RUB: "₽",
  GBP: "£",
  CNY: "¥",
  KZT: "₸",
  TRY: "₺",
  JPY: "¥",
  CHF: "₣",
  UZS: "UZ",
  XAU: "Au",
  XAG: "Ag",
  XPT: "Pt",
  XPD: "Pd",
};

const SIZES = {
  sm: "size-8 text-sm",
  md: "size-10 text-base",
  lg: "size-12 text-lg",
};

export function currencySymbol(code: string): string {
  return SYMBOLS[code] ?? code.slice(0, 1);
}

// Metallar (XAU, XAG…) oltin tusda, valyutalar brend rangida
export function CurrencyBadge({ code, size = "md", className }: { code: string; size?: keyof typeof SIZES; className?: string }) {
  const tone = code.startsWith("X") ? "bg-accent-soft text-accent" : "bg-primary-soft text-primary";
  return (
    <span
      aria-hidden="true"
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-bold", tone, SIZES[size], className)}
    >
      {currencySymbol(code)}
    </span>
  );
}
