// Statik eksportni (out/) lokal tekshirish uchun kichik server — haqiqiy hostingdek ishlaydi:
// /uz/banklar/ → out/uz/banklar/index.html, topilmasa → out/404.html.
// Ishga tushirish: npm run build && npm start  (port: PORT yoki 3300)
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

const ROOT = resolve(process.argv[2] || "out");
const PORT = Number(process.env.PORT || 3300);
const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

async function resolveFile(urlPath) {
  // Yo'l out/ papkasidan tashqariga chiqmasin (../ hujumi)
  const safe = normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, "");
  const full = join(ROOT, safe);
  if (!full.startsWith(ROOT)) return null;
  for (const candidate of [full, join(full, "index.html"), `${full}.html`]) {
    try {
      if ((await stat(candidate)).isFile()) return candidate;
    } catch {
      // keyingi variant
    }
  }
  return null;
}

createServer(async (req, res) => {
  let path = (req.url || "/").split("?")[0];
  if (BASE_PATH && path.startsWith(BASE_PATH)) path = path.slice(BASE_PATH.length) || "/";
  // trailingSlash: true — papka yo'llari "/" bilan tugashi kerak (hosting ham shunday yo'naltiradi)
  if (!extname(path) && !path.endsWith("/")) {
    res.writeHead(308, { Location: `${BASE_PATH}${path}/` });
    return res.end();
  }
  const file = await resolveFile(path);
  const target = file || join(ROOT, "404.html");
  try {
    const body = await readFile(target);
    res.writeHead(file ? 200 : 404, { "Content-Type": TYPES[extname(target)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("404");
  }
}).listen(PORT, () => console.log(`out/ → http://127.0.0.1:${PORT}${BASE_PATH}/`));
