// Next.js 16 statik eksportidagi Windows xatosini tuzatadi.
// Brauzer oldindan yuklash fayllarini tekis nom bilan so'raydi: uz/__next.!KHNpdGUp.$d$lang.txt
// Windows'da esa build ularni papkalarga yozadi:               uz/__next.!KHNpdGUp/$d$lang.txt
// (sabab: next/dist/export yo'lni "\" bilan oladi, faqat "/" ni nuqtaga almashtiradi).
// Linux/macOS'da hech narsa qilmaydi — u yerda fayllar allaqachon to'g'ri.
import { readdir, rename, rm, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";

const OUT = process.argv[2] || "out";

async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => (entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)])),
  );
  return nested.flat();
}

async function flattenSegmentDir(segmentDir) {
  const parent = join(segmentDir, "..");
  const prefix = segmentDir.slice(parent.length + 1); // "__next.!KHNpdGUp"
  let moved = 0;
  for (const file of await listFiles(segmentDir)) {
    const flatName = `${prefix}.${relative(segmentDir, file).split(sep).join(".")}`;
    await rename(file, join(parent, flatName));
    moved += 1;
  }
  await rm(segmentDir, { recursive: true, force: true });
  return moved;
}

async function walk(dir) {
  let moved = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = join(dir, entry.name);
    if (entry.name.startsWith("__next.")) moved += await flattenSegmentDir(full);
    else if (entry.name !== "_next") moved += await walk(full);
  }
  return moved;
}

try {
  await stat(OUT);
} catch {
  console.error(`fix-export-segments: "${OUT}" papkasi topilmadi`);
  process.exit(0);
}
const moved = await walk(OUT);
if (moved) console.log(`fix-export-segments: ${moved} ta oldindan yuklash fayli toʻgʻri nomga oʻtkazildi`);
