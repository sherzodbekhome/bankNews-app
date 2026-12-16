# BankNews veb-sayt + admin panel — shartnoma (source of truth)

Repo: `G:\Vs loyihalar\Loyihalar\bankNews-app` (Bash: `"/g/Vs loyihalar/Loyihalar/bankNews-app"`), branch `yaxshilash`.
Bu hujjat backend agenti, sayt agenti, admin agenti va reviewer uchun yagona manba. O'zgartirish kerak bo'lsa —
`NOTES.md` ga yozing (pastda), koordinator hal qiladi.

## 0. Umumiy qoidalar
- **`frontend/` ga TEGMANG.** U Telegram Mini App / mobil ilova; uni hozir Codex (boshqa AI) faol o'zgartiryapti.
  Mobil ilovaga analytics ulash — koordinator ishi.
- Git commit/push qilmang, git config ga tegmang. Fayllarni o'chirib-qayta yozmang (Write bilan mavjud faylni
  butunlay almashtirmang) — boshqa agent ham tahrirlayotgan bo'lishi mumkin, `Edit` ishlating.
- Kod uslubi (foydalanuvchi qoidasi): izohlar o'zbekcha (lotin) va **nima uchun**ligini tushuntiradi; nomlar inglizcha;
  fayl nomlari kebab-case (Python modullari snake_case); funksiyalar kichik; xatolar foydalanuvchiga qisqa o'zbekcha matn.
- Klientga hech qachon `str(exception)` yoki stack trace qaytarilmaydi. Xato formati: `{"ok": false, "error": "...", "code"?: "..."}`.
- Sir (token, kalit) hech qachon logga yoki javobga chiqmaydi.

## 1. Platformalar va statistika (foydalanuvchi talabi)
Admin panel **4 ta platforma** bo'yicha nechta odam kirayotgani va kimlar ekanini ko'rsatishi kerak:

| platform | qayerdan | kim yozadi |
|---|---|---|
| `web` | yangi veb-sayt (`web/`) | sayt `POST /api/track` |
| `tg_miniapp` | `frontend/` Telegram ichida ochilganda | mobil ilova `POST /api/track` |
| `mobile` | `frontend/` Telegram tashqarisida (telefon brauzeri / o'rnatilgan PWA) | mobil ilova `POST /api/track` |
| `tg_bot` | botga yozganlar (chat) | backend bot middleware (server ichida, HTTP emas) |

- `visitor_id`: klient localStorage `bn_vid` da saqlaydigan tasodifiy UUID (qurilma). Bot uchun `tg:<telegram_id>`.
- Kirgan foydalanuvchi bo'lsa (Bearer token), server `user_uid` ni tokendan oladi (klient yuborgan uid ga ishonilmaydi).
- **Online** = `last_seen` oxirgi 5 daqiqa ichida. **Bugun/hafta/oy** = `analytics_daily` dagi distinct visitor (Asia/Tashkent kuni bo'yicha).
- Klient: sahifa ochilganda + yo'l (route) o'zgarganda + sahifa ko'rinib turganda har 60 s da `POST /api/track`.
- Maxfiylik: IP saqlanmaydi; faqat visitor_id, platforma, yo'l, til, qurilma turi.

## 2. Ma'lumotlar bazasi (PostgreSQL, asyncpg) — yangi jadvallar
Hammasi `core/database.py` dagi idempotent `_SCHEMA` ga qo'shiladi (`CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS`).
```sql
analytics_visitors(visitor_id TEXT, platform TEXT, user_uid TEXT NULL, first_seen TIMESTAMPTZ, last_seen TIMESTAMPTZ,
                   last_path TEXT, lang TEXT, device TEXT, hits BIGINT, PRIMARY KEY(visitor_id, platform))
  -- indekslar: last_seen, user_uid
analytics_daily(day DATE, platform TEXT, visitor_id TEXT, user_uid TEXT NULL, hits INT, PRIMARY KEY(day, platform, visitor_id))
app_settings(key TEXT PRIMARY KEY, value TEXT, is_secret BOOLEAN, updated_by TEXT, updated_at TIMESTAMPTZ)
audit_log(id BIGSERIAL PK, actor_uid TEXT, actor_name TEXT, action TEXT, target TEXT, details JSONB, created_at TIMESTAMPTZ)
bank_products(id BIGSERIAL PK, bank TEXT, kind TEXT CHECK (kind IN ('deposit','credit')), rate NUMERIC, min_amount NUMERIC NULL,
              max_amount NUMERIC NULL, term_months INT NULL, currency TEXT DEFAULT 'UZS', note TEXT, as_of DATE,
              active BOOLEAN DEFAULT TRUE, updated_by TEXT, updated_at TIMESTAMPTZ)
broadcasts(id TEXT PK, text TEXT, lang TEXT, has_media BOOLEAN, status TEXT, total INT, sent INT, failed INT,
           created_by TEXT, created_at TIMESTAMPTZ, finished_at TIMESTAMPTZ)
scheduled_posts(id BIGSERIAL PK, text TEXT, photo_url TEXT NULL, send_at TIMESTAMPTZ, status TEXT DEFAULT 'pending',
                sent_at TIMESTAMPTZ NULL, error TEXT NULL, created_by TEXT, created_at TIMESTAMPTZ)
ALTER TABLE web_users ADD COLUMN blocked BOOLEAN DEFAULT FALSE, blocked_reason TEXT
ALTER TABLE users     ADD COLUMN blocked BOOLEAN DEFAULT FALSE
```
- `bank_products` bo'sh bo'lsa, `frontend/modules/calculator-data.js` dagi depozit/kredit qiymatlari bilan bir marta to'ldiriladi
  (`as_of = '2026-12-15'`, `note = "Tekshirilmagan — admin yangilashi kerak"`).
- `analytics_daily` 400 kundan eskisi cron tick da o'chiriladi.
- Bloklangan foydalanuvchi: user API lari `403 {"code":"blocked","error":"Hisobingiz bloklangan"}`; bot uning xabarlariga javob bermaydi; broadcast uni o'tkazib yuboradi.

## 3. API (aiohttp). Auth: `Authorization: Bearer <Firebase ID token | tg.… session>` (mavjud mexanizm)
CORS mavjud middleware orqali (`GET, POST, PUT, DELETE, OPTIONS`; `PUT` ni ham qo'shing). Hamma javob JSON, `ok` maydoni bilan.

### 3.1 Ochiq
- `GET /api/public-config` → `{ok, config:{site_name, bot_username, channel_url, support_telegram, support_email, maintenance_banner, ai_enabled}}` (60 s kesh; sirlar YO'Q)
- `POST /api/track` body `{visitor_id, platform:"web"|"tg_miniapp"|"mobile", path?, lang?:"uz"|"ru"|"en", device?:"mobile"|"desktop"}` (+ ixtiyoriy Bearer) → `204`.
  Validatsiya: visitor_id 8–64 belgi `[A-Za-z0-9_:-]`; path ≤ 200; bir (visitor, platform) uchun 30 s ichida takror kelsa — jim tashlanadi (xotirada). DB yo'q bo'lsa ham `204`.
- `GET /api/bank-products?kind=deposit|credit` → `{ok, items:[{id, bank, kind, rate, min_amount, max_amount, term_months, currency, note, as_of, updated_at}]}` (faqat active; 5 daqiqa kesh)
- `POST /api/auth/telegram-widget` body = Telegram Login Widget maydonlari `{id, first_name, last_name?, username?, photo_url?, auth_date, hash}` →
  `/api/auth/telegram` bilan aynan bir xil javob (`{ok, token:"tg.…", user:{…}}`). Tekshiruv: https://core.telegram.org/widgets/login
  (secret_key = SHA256(bot_token), hash = HMAC_SHA256(data_check_string, secret_key)); auth_date 24 soatdan eski bo'lsa rad.
- Mavjudlari o'zgarmaydi: `/api/auth/telegram`, `/api/auth/verify`, `/api/user/*`, `/api/ai/analyze`, `/api/crypto/top`, `/api/p2p`, `/health`.

### 3.2 Admin (`is_admin` shart: 401 token yo'q/yaroqsiz, 403 admin emas, 503 DB yo'q). Har bir yozuvchi amal `audit_log` ga yoziladi.
`is_admin` = (env `ADMIN_ID`/`ADMIN_UIDS`/`ADMIN_EMAILS` — **har doim**, panel orqali o'chirib bo'lmaydi, "qulflanib qolish"dan himoya)
YOKI (sozlamalardagi `admin_telegram_ids` / `admin_uids` / `admin_emails`+email_verified).

- `GET /api/admin/overview` →
  ```json
  {"ok":true,"generated_at":"ISO","online_window_min":5,
   "platforms":{"web":{"online":0,"today":0,"week":0,"month":0,"total":0},"tg_miniapp":{…},"mobile":{…},"tg_bot":{…}},
   "totals":{"online":0,"today":0,"registered_users":0,"bot_users":0,"active_alerts":0,"portfolios":0,"blocked":0},
   "daily":[{"day":"2026-11-16","web":0,"tg_miniapp":0,"mobile":0,"tg_bot":0}]}
  ```
  `daily` — oxirgi 30 kun, bo'sh kunlar 0 bilan, eskidan yangiga.
- `GET /api/admin/online` → `{ok, items:[{visitor_id, platform, last_seen, last_path, device, lang, user:{uid,name,email,username}|null}]}` (oxirgi 5 daqiqa, ≤200, yangi birinchi)
- `GET /api/admin/users?q=&platform=&status=all|active|blocked&page=1&page_size=50` →
  `{ok, total, page, page_size, items:[{uid, name, email, username, telegram_id, provider, platforms:["web","tg_bot"], created_at, last_seen, blocked, is_admin}]}`
  Foydalanuvchilar = `web_users` ∪ bot `users` (uid = `tg:<user_id>`), uid bo'yicha birlashtiriladi; `platforms` — `analytics_visitors` (user_uid) + bot uchun `tg_bot`.
  `q` — ism/email/username/telegram_id bo'yicha qidiruv. Tartib: last_seen kamayish.
- `GET /api/admin/user?uid=<uid>` → `{ok, user:{…yuqoridagi…, alerts:[…], portfolio_items:N, recent:[{day, platform, hits}] (oxirgi 30)}}`
- `POST /api/admin/user/block` `{uid, blocked:bool, reason?}` → `{ok}` (o'zini bloklay olmaydi → 400)
- Broadcast (mavjud, saqlanadi): `POST /api/admin/broadcast` JSON `{text, lang:"all"|"uz"|"ru"}` yoki multipart `text, lang, media` →
  `202 {ok, job_id, status, total, sent, failed, started_at, finished_at, message?, duplicate?}`; `GET /api/admin/broadcast/{job_id}` → `{ok, …job}`.
  **Yangi:** joblar `broadcasts` jadvaliga ham yoziladi; `GET /api/admin/broadcasts?page=` → `{ok, items:[{id, text, lang, has_media, status, total, sent, failed, created_by, created_at, finished_at}]}`.
  `GET /api/admin/broadcast-audience?lang=all|uz|ru` → `{ok, count}` (bloklanganlarsiz).
- Kanal: `GET /api/admin/channel` → `{ok, channel_id, channel_url, auto:{enabled, times:["09:00","15:00","21:00"]}, scheduled:[{id, text, photo_url, send_at, status, sent_at, error, created_by}], recent_slots:[{slot, sent_at}]}`
  `POST /api/admin/channel/posts` `{text, photo_url?, send_at?:ISO|null}` (null = hozir yuborish) → `{ok, id, status}`;
  `DELETE /api/admin/channel/posts/{id}` → `{ok}` (faqat pending). Kutilayotgan postlar cron tick da yuboriladi.
  Avto-post sozlamalari (`channel_auto_enabled`, `channel_post_times`) — Sozlamalar API orqali.
- Bank mahsulotlari: `GET /api/admin/bank-products` (nofaollar ham) → `{ok, items:[…+active, updated_by]}`;
  `POST /api/admin/bank-products` `{bank, kind, rate, min_amount?, max_amount?, term_months?, note?, as_of?}` → `{ok, id}`;
  `PUT /api/admin/bank-products/{id}` (qisman maydonlar) → `{ok}`; `DELETE /api/admin/bank-products/{id}` → `{ok}` (active=false).
  Validatsiya: rate 0–100, bank 2–60 belgi, kind deposit|credit.
- Qo'lda kurs (mavjud): `POST /api/admin/rate {currency, buy, sell}`; **yangi** `GET /api/admin/rates` → `{ok, items:[{currency, buy, sell, updated_at}]}`.
- Ma'lumot manbasi: `GET /api/admin/data-health` →
  `{ok, banks_data:{updated, age_minutes, stale, currencies:{USD:{banks:28}, …}, cbu:{USD:…}, metals:{XAU:…}|null, metals_updated}, workflow:{runs:[{id, status, conclusion, created_at, html_url}]}|null, can_trigger}`
  (`stale` = 13 soatdan eski; GitHub public API, 5 daqiqa kesh). `POST /api/admin/data-refresh` → `update-banks.yml` ga workflow_dispatch (sozlamadagi `github_token`); token yo'q → `400 {code:"no_token"}`.
- Sozlamalar: `GET /api/admin/settings` →
  `{ok, groups:[{key, title, items:[{key, label, description, type, value?, is_set?, last4?, source:"db"|"env"|"default", env_name?, public:bool}]}], checklist:[{key, label, ok, hint}]}`
  `PUT /api/admin/settings` `{values:{key: value}}` → `{ok, saved:[keys]}`. Sir uchun: `""`/yo'q = o'zgarmaydi, `null` = o'chirish.
  Sirni o'zgartirish uchun Firebase token `auth_time` 15 daqiqadan yangi bo'lishi kerak, aks holda `401 {code:"reauth_required"}`
  (tg. sessiya uchun bu talab yo'q). Sirlar DB da Fernet bilan shifrlanadi (kalit: env `SETTINGS_KEY`, bo'lmasa BOT_TOKEN dan derivatsiya + checklist ogohlantirishi).
  Javobda sir qiymati HECH QACHON qaytmaydi (faqat `is_set`, `last4`).
- Jurnal: `GET /api/admin/audit?page=` → `{ok, items:[{id, actor_uid, actor_name, action, target, details, created_at}]}`

### 3.3 Sozlamalar ro'yxati (registry; env — zaxira)
| guruh | key | type | env | izoh |
|---|---|---|---|---|
| general | site_name | text | — | default "BankNews" (public) |
| general | support_telegram | text | — | @username (public) |
| general | support_email | text | — | (public) |
| general | maintenance_banner | textarea | — | bo'sh = ko'rsatilmaydi (public) |
| telegram | bot_username | text | — | Telegram Login Widget uchun (public) |
| telegram | channel_id | text | CHANNEL_ID | |
| telegram | channel_url | text | — | (public) |
| telegram | channel_auto_enabled | bool | — | default true |
| telegram | channel_post_times | time-list | — | default "09:00,15:00,21:00" (Toshkent) |
| admins | admin_emails | list | ADMIN_EMAILS | |
| admins | admin_telegram_ids | list | ADMIN_ID | |
| admins | admin_uids | list | ADMIN_UIDS | |
| ai | ai_enabled | bool | — | default true (public) |
| ai | gemini_api_key | secret | GEMINI_API_KEY | |
| ai | gemini_model | text | GEMINI_MODEL | default gemini-2.5-flash |
| integrations | github_token | secret | — | data-refresh uchun |
| integrations | sentry_dsn | secret | SENTRY_DSN | |

Checklist (faqat o'qish, deploy darajasi): DATABASE_URL, BOT_TOKEN, CRON_SECRET, WEBHOOK_URL, SETTINGS_KEY o'rnatilganmi;
qo'lda: "Firebase → Authorized domains ga sayt domenini qo'shing", "BotFather → /setdomain (Telegram Login uchun)", "Firebase → Email/Password yoqilgan".
Backend kodi sozlamani `settings.get(key)` orqali o'qiydi (DB → env → default, 60 s xotira kesh).

## 4. Veb-sayt (`web/`)
Next.js 16 (App Router) + TypeScript (strict) + Tailwind CSS 4. `output: 'export'` (statik), `trailingSlash: true`,
`images.unoptimized`, basePath = `NEXT_PUBLIC_BASE_PATH` (default bo'sh — o'z domeni). Dev port: **3300**.
API bazasi: `NEXT_PUBLIC_API_BASE` (default `https://banknews-bot.onrender.com`), localStorage `bn_api_base` bilan almashtirsa bo'ladi (dev).
Statik eksport: **dinamik segmentlar faqat `generateStaticParams` bilan** (valyuta kodlari, bank sluglari, tillar). Admin ichida dinamik segment yo'q — query param / drawer.

### 4.1 Yo'llar (sayt — 3 tilda: `uz` (asosiy), `ru`, `en`)
| yo'l | mazmun |
|---|---|
| `/` | brauzer tiliga qarab `/uz/` `/ru/` `/en/` ga yo'naltirish (meta refresh + JS) |
| `/[lang]/` | Bosh sahifa: MB kurslari (USD/EUR/RUB katta kartalar, o'zgarish), eng foydali bank (olish/sotish), konvertor, boshqa valyutalar jadvali, metall/kripto qisqacha, AI tahlil teaser, yangilangan vaqt |
| `/[lang]/valyuta/[code]/` | USD, EUR, RUB, GBP, CNY, KZT, TRY, JPY, CHF: MB kursi, tarix grafigi, banklar jadvali (saralanadi), konvertor, FAQ (SEO) |
| `/[lang]/banklar/` | Barcha banklar × valyuta olish/sotish jadvali, qidiruv, saralash, eng yaxshisi belgilangan |
| `/[lang]/bank/[slug]/` | Bank sahifasi: kurslari, spread, depozit/kredit mahsulotlari (`/api/bank-products`, klientda) |
| `/[lang]/kalkulyator/` | Konvertor, kredit (annuitet/differensial, 0%), depozit (kapitalizatsiya), maosh — `frontend/calc-core.js` formulalari TS ga ko'chiriladi + testlar |
| `/[lang]/kripto/` | Top kriptovalyutalar (CoinGecko → backend `/api/crypto/top` zaxira), UZS da |
| `/[lang]/metallar/` | Oltin, kumush, platina, palladiy (`banks_data.json` `metals`), gramm va UZS da |
| `/[lang]/tahlil/` | AI bozor tahlili (`/api/ai/analyze`), ogohlantirish: moliyaviy maslahat emas |
| `/[lang]/kirish/` | Kirish: Google, pochta+parol (ro'yxatdan o'tish, parolni tiklash, tasdiqlash), Telegram Login Widget |
| `/[lang]/kabinet/` | (faqat klient) profil, pochta tasdiqlash, ogohlantirishlar CRUD, portfel, sevimli valyutalar, Telegram bog'lash ma'lumoti |
| `/[lang]/maxfiylik/`, `/[lang]/haqida/` | Maxfiylik siyosati (statistika qanday yig'ilishi), loyiha haqida, bog'lanish |

SEO: har sahifada `generateMetadata` (title/description har tilda), `alternates.languages` (hreflang), OpenGraph, `app/sitemap.ts`, `app/robots.ts`, JSON-LD.
Ma'lumot: build vaqtida `../backend/banks_data.json` (fs) dan statik sahifalar; brauzerda yangisini
`https://raw.githubusercontent.com/sherzodbekhome/bankNews-app/main/backend/banks_data.json` dan oladi (xato bo'lsa — build ma'lumoti).
Bank sluglari: nomdan lotin, kichik harf, `-` (`Kapitalbank` → `kapitalbank`, `O'zsanoatqurilishbank` → `ozsanoatqurilishbank`).

### 4.2 Admin (`/admin/…` — faqat o'zbekcha, `noindex`)
| yo'l | mazmun |
|---|---|
| `/admin/` | Umumiy ko'rinish: 4 platforma kartasi (online, bugun, hafta, oy, jami), 30 kunlik DAU grafigi platformalar bo'yicha, jami ko'rsatkichlar, hozir online ro'yxati (30 s da yangilanadi) |
| `/admin/foydalanuvchilar/` | Jadval: qidiruv, platforma/holat filtri, sahifalash; qator bosilsa drawer (`?uid=`): batafsil, bloklash |
| `/admin/xabarlar/` | Broadcast: matn + rasm/video, til, auditoriya soni, tasdiqlash, progress (polling), tarix |
| `/admin/kanal/` | Avto-postlar (yoqish, vaqtlar), rejalashtirilgan postlar CRUD, oxirgi yuborilganlar |
| `/admin/kurslar/` | Depozit/kredit mahsulotlari CRUD jadvali, qo'lda kurs, ma'lumot manbasi holati + "Hozir yangilash" |
| `/admin/sozlamalar/` | Guruhlangan sozlamalar formasi + tayyorlik checklist; sirlar faqat yoziladi ("o'rnatilgan ••••1234") |
| `/admin/jurnal/` | Audit jurnali |
Kirmagan → kirish formasi (umumiy auth komponenti); kirgan, lekin admin emas → "Ruxsat yo'q" ekrani.

### 4.3 Papkalar va egalik
```
web/
  src/app/(root)/            — "/" yo'naltirish            [SAYT agenti]
  src/app/(site)/[lang]/…    — sayt sahifalari            [SAYT agenti]
  src/app/(admin)/admin/…    — admin sahifalari           [ADMIN agenti]
  src/components/ui/         — umumiy UI kit              [koordinator; qo'shish mumkin, imzoni o'zgartirmang]
  src/components/site/       — sayt komponentlari         [SAYT]
  src/components/admin/      — admin komponentlari        [ADMIN]
  src/components/auth/       — kirish formasi, TG widget  [koordinator yaratadi, SAYT kengaytiradi]
  src/lib/api.ts, lib/auth/, lib/analytics.ts, lib/format.ts — umumiy [koordinator]
  src/lib/rates/, lib/calc/  — kurs ma'lumoti, kalkulyator [SAYT]
  src/lib/admin/             — admin API klienti/tiplari  [ADMIN]
  src/i18n/                  — lug'atlar uz/ru/en          [SAYT]
backend/**                   — [BACKEND agenti]
```
Yangi npm paket kerak bo'lsa — o'zingiz o'rnatmang, `NOTES.md` ga yozing (bir vaqtda `npm install` lock faylni buzadi).

### 4.4 Dizayn
Professional fintech; brend: navy `#0a1628`/`#102a4c`, oltin `#d4a843`; fon (yorug') `#f5f7fa`; Inter, raqamlar `tabular-nums`.
Yorug' + qorong'i (`html.dark`, tizim sozlamasi + qo'lda tanlash). Kontrast ≥ 4.5:1, fokus ko'rinadi, `prefers-reduced-motion`.
Desktop birinchi (1280+ keng jadvallar), lekin 360 px gacha moslashadi. Raqam formati: minglik — oddiy bo'sh joy (U+00A0), kasr — nuqta.

### 4.5 Matn (i18n)
O'zbekcha — rasmiy lotin: `oʻ`, `gʻ` (U+02BB), tutuq `ʼ` (U+02BC). Har bir foydalanuvchiga ko'rinadigan matn lug'atdan;
`ru`/`en` lug'atlar `uz` bilan bir xil kalitlarga ega (TypeScript tipi majbur qiladi).

## 5. Lokal muhit (sinov uchun)
- PostgreSQL 17 (embedded, ishlab turibdi): `postgresql://bn:bnlocal@127.0.0.1:55432/banknews`.
  Testlar uchun alohida baza oching (masalan `banknews_test_<agent>`) — asosiy `banknews` dev ma'lumot uchun.
- Python venv: `C:/Users/user/AppData/Local/Temp/claude/s/320990183935/scratchpad/venv/Scripts/python.exe` (backend talablari o'rnatilgan).
- Backend: `cd backend && BOT_TOKEN='123456:TEST-fake' PORT=8099 ADMIN_ID=777000111 DATABASE_URL=… SETTINGS_KEY=… CRON_SECRET=dev python -m telegram_bot.bot`
- Admin sessiya tokeni (sinov): `node <scratchpad>/tools/mint-token.mjs` → admin (telegram id 777000111) uchun `tg.…` token chiqaradi
  (backend 8099 da ishlab turishi kerak). Saytda: localStorage `bn_web_tg_token` ga qo'yiladi.
- Brauzer testi: `<scratchpad>/tools/node_modules/puppeteer-core` + Chrome `C:\Program Files\Google\Chrome\Application\chrome.exe`.

## 6. NOTES.md (agentlararo xabarlar)
`C:/Users/user/AppData/Local/Temp/claude/s/320990183935/scratchpad/bank-web/NOTES.md` — savollar, shartnomadan chetlanish,
kerakli paketlar. Har yozuv: `[agent] [vaqt] matn`.
