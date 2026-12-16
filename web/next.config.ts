import type { NextConfig } from "next";

// Sayt to'liq statik (HTML/CSS/JS) eksport qilinadi: istalgan bepul hostingda (Cloudflare Pages,
// GitHub Pages, Vercel) o'z domeni bilan ishlaydi, alohida Node server kerak emas.
// API — alohida backend (Render), sayt unga brauzerdan murojaat qiladi.
// Eslatma: statik eksport cacheComponents/partialPrefetching ni qo'llab-quvvatlamaydi — shuning uchun yoqilmagan.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  output: "export",
  // /uz/banklar -> /uz/banklar/index.html: statik hostinglar papka indeksini to'g'ri beradi
  trailingSlash: true,
  basePath: basePath || undefined,
  images: { unoptimized: true },
  // Bir nechta root layout (sayt / admin) — 404 uchun app/global-not-found.tsx
  experimental: { globalNotFound: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
