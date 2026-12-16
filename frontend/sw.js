// BankNews service worker — offlayn ishlash uchun app-shell kesh.
//
// MUHIM: app.js / style.css / index.html o'zgargan har bir deployda VERSION ni
// oshiring. Shell "cache-first" xizmat qilinadi, shuning uchun versiya
// o'zgarmasa foydalanuvchi eski fayllarni ko'raveradi. Versiya o'zgarganda
// sahifa "Yangi versiya mavjud — yangilash" xabarini ko'rsatadi.
const VERSION = 'bn-2026-12-15-upgrade12-analytics1';
// index.html dagi ?v= bilan AYNAN bir xil bo'lsin (style.css, calc-core.js, app.js) —
// shell aynan sahifa so'raydigan URL bilan oldindan keshlanadi
const ASSET_V = '10';
const SHELL_CACHE = `${VERSION}-shell`;
const DATA_CACHE = 'bn-data'; // banks_data.json — versiyaga bog'liq emas, eski ma'lumot offlaynda kerak
const CDN_CACHE = 'bn-cdn';   // versiyali CDN kutubxonalar (Chart.js) — URL o'zgarmas

const FLAGS = ['us', 'eu', 'ru', 'gb', 'cn', 'kz', 'tr', 'jp', 'ch', 'uz'];
const SHELL = [
  './',
  './index.html',
  `./style.css?v=${ASSET_V}`,
  `./calc-core.js?v=${ASSET_V}`,
  './modules/api-client.js?v=1',
  './modules/market-data.js?v=1',
  './modules/auth-client.js?v=2',
  './modules/email-auth.js?v=1',
  './modules/email-auth.css?v=1',
  './modules/calculator-data.js?v=1',
  './modules/reference-data.js?v=1',
  './modules/locale-data.js?v=1',
  './modules/ui-config.js?v=1',
  './modules/calculator-forms.js?v=1',
  `./app.js?v=${ASSET_V}`,
  './modules/analytics.js?v=1',
  './modules/ui-shell.js?v=1',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  ...FLAGS.map(f => `./flags/${f}.svg`),
];

// Hech qachon keshlanmaydigan manbalar: API, Firebase/Google autentifikatsiya, Telegram
const NEVER_CACHE = [
  /banknews-bot\.onrender\.com/,
  /(^|\.)google(apis)?\.com$/,
  /(^|\.)gstatic\.com$/,
  /(^|\.)firebase(app)?\.com$/,
  /(^|\.)firebaseio\.com$/,
  /(^|\.)telegram\.org$/,
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // cache:'reload' — brauzerning HTTP keshidan eski nusxa olinmasin
    await cache.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })));
    // skipWaiting bu yerda chaqirilmaydi: yangi versiya foydalanuvchi
    // "yangilash" tugmasini bosganda (SKIP_WAITING xabari) faollashadi.
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, DATA_CACHE, CDN_CACHE]);
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith('bn-') && !keep.has(n)).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

const isBanksData = url => url.pathname.endsWith('/banks_data.json');

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (NEVER_CACHE.some(re => re.test(url.hostname))) return;
  // API qaysi domenda bo'lmasin (masalan lokal test serveri) — hech qachon keshlanmaydi
  if (url.pathname.includes('/api/')) return;

  // 1) Kurs ma'lumotlari — stale-while-revalidate (raw.githubusercontent yoki nisbiy yo'l)
  if (isBanksData(url)) {
    event.respondWith(staleWhileRevalidate(event, req, DATA_CACHE));
    return;
  }

  const sameOrigin = url.origin === self.location.origin;

  // 2) Sahifa (navigatsiya) — avval tarmoq, bo'lmasa keshdagi index.html.
  //    HTML doim yangi bo'lsa, undagi app.js?v=N havolalari ham yangilanadi.
  if (req.mode === 'navigate' && sameOrigin) {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        if (fresh.ok) (await caches.open(SHELL_CACHE)).put('./index.html', fresh.clone());
        return fresh;
      } catch (_) {
        return (await caches.match('./index.html')) || (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }

  // 3) O'z domenimizdagi statik fayllar (shell) — cache-first
  if (sameOrigin) {
    event.respondWith(cacheFirst(req, SHELL_CACHE));
    return;
  }

  // 4) Versiyali CDN (Chart.js) — URL o'zgarmas, cache-first
  if (url.hostname === 'cdn.jsdelivr.net') {
    event.respondWith(cacheFirst(req, CDN_CACHE));
  }
  // Qolgan tashqi so'rovlar (kripto API, rasm va h.k.) — SW aralashmaydi
});

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
    return res;
  } catch (err) {
    // Offlayn: boshqa ?v= li so'rovga keshdagi shu fayl (so'rov parametrisiz moslab) beriladi
    const loose = await caches.match(req, { ignoreSearch: true });
    if (loose) return loose;
    throw err;
  }
}

async function staleWhileRevalidate(event, req, cacheName) {
  const cache = await caches.open(cacheName);
  // Kalit so'rov parametrlarisiz — ?t=... qo'shilsa ham bitta yozuv saqlanadi
  const key = req.url.split('?')[0];
  const cached = await cache.match(key);
  const network = fetch(req).then(res => {
    if (res.ok) cache.put(key, res.clone());
    return res;
  });
  if (cached) {
    event.waitUntil(network.catch(() => {})); // fonda yangilanadi
    return cached;
  }
  return network;
}
