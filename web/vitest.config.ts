import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Testlar sof funksiyalar uchun (kalkulyator formulalari, formatlash, slug): brauzer kerak emas
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
