import { describe, expect, it } from "vitest";
import { sanitizePortfolio } from "./portfolio";
import { analysisParagraphs, signalLevel } from "./analysis";
import { telegramUrl } from "./telegram";
import { coinPriceDigits } from "./crypto";
import { normalizePublicConfig } from "@/lib/public-config";

describe("sanitizePortfolio", () => {
  it("mobil ilova yozuvini o'zgartirmaydi", () => {
    expect(sanitizePortfolio([{ id: 1700000000000, sym: "USD", amt: 100, buyPrice: 12500 }])).toEqual([
      { id: 1700000000000, sym: "USD", amt: 100, buyPrice: 12500 },
    ]);
  });

  it("noto'g'ri yozuvlarni tozalaydi va tashlaydi", () => {
    const result = sanitizePortfolio(
      [{ sym: "btc!", amt: "0.5" }, { sym: "", amt: 3 }, { sym: "EUR", amt: 0 }, null, { sym: "verylongsymbolname", amt: 1, buyPrice: "x" }],
      1000,
    );
    expect(result).toEqual([
      { id: 1000, sym: "BTC", amt: 0.5, buyPrice: 0 },
      { id: 1004, sym: "VERYLONGSY", amt: 1, buyPrice: 0 },
    ]);
  });

  it("massiv bo'lmasa bo'sh", () => {
    expect(sanitizePortfolio({ sym: "USD" })).toEqual([]);
    expect(sanitizePortfolio(undefined)).toEqual([]);
  });
});

describe("AI tahlil", () => {
  it("signal darajasi belgidan olinadi", () => {
    expect(signalLevel("🟢 Kuchli")).toBe("strong");
    expect(signalLevel("🟡 O'rtacha")).toBe("moderate");
    expect(signalLevel("🔴 Kuchsiz")).toBe("weak");
    expect(signalLevel("?")).toBeNull();
    expect(signalLevel(undefined)).toBeNull();
  });

  it("paragraflar bo'sh qatorlarsiz", () => {
    expect(analysisParagraphs("Birinchi.\n\n  Ikkinchi.  \n\n\nUchinchi.")).toEqual(["Birinchi.", "Ikkinchi.", "Uchinchi."]);
    expect(analysisParagraphs(undefined)).toEqual([]);
  });
});

describe("telegramUrl", () => {
  it("har xil yozuvni t.me havolaga keltiradi", () => {
    expect(telegramUrl("@banknews_bot")).toBe("https://t.me/banknews_bot");
    expect(telegramUrl("banknews")).toBe("https://t.me/banknews");
    expect(telegramUrl("t.me/banknews")).toBe("https://t.me/banknews");
    expect(telegramUrl(" https://t.me/banknews ")).toBe("https://t.me/banknews");
  });

  it("http(s) dan boshqa sxema havolaga aylanmaydi (javascript:, data:)", () => {
    for (const value of ["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:x"]) {
      expect(telegramUrl(value).startsWith("https://t.me/")).toBe(true);
    }
  });
});

describe("coinPriceDigits", () => {
  it("arzon tangaga ko'proq kasr", () => {
    expect(coinPriceDigits(98000)).toBe(2);
    expect(coinPriceDigits(0.52)).toBe(4);
    expect(coinPriceDigits(0.0000123)).toBe(8);
  });
});

describe("normalizePublicConfig", () => {
  it("null yoki noto'g'ri tipdagi maydon zaxira qiymatga almashtiriladi", () => {
    const config = normalizePublicConfig({ channel_url: null, bot_username: 42, maintenance_banner: "Ish", ai_enabled: "no", extra: "x" });
    expect(config.channel_url).toBe("");
    expect(config.bot_username).toBe("");
    expect(config.maintenance_banner).toBe("Ish");
    expect(config.ai_enabled).toBe(true);
    expect(config.site_name).toBe("BankNews");
    expect("extra" in config).toBe(false);
    expect(normalizePublicConfig(undefined).site_name).toBe("BankNews");
  });
});
