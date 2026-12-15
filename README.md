# BankNews

O'zbekiston valyuta kurslari ilovasi: tijorat banklari kurslari (bank.uz), Markaziy bank (CBU)
rasmiy kursi, kripto, qimmatbaho metallar, Binance P2P va AI tahlil. Telegram Mini App sifatida
ham, oddiy sayt sifatida ham ishlaydi, kanalga avtomatik postlar yuboradi.

- Sayt: https://sherzodbekhome.github.io/bankNews-app/frontend/
- Bot va API: https://banknews-bot.onrender.com (`/health`)

## Arxitektura

```
 GitHub Actions: update-banks.yml (kuniga 3 marta)
   └─ backend/scripts/fetch_banks.py → tekshiruv → backend/banks_data.json (commit, [skip render])
                                                            │
 GitHub Pages (statik frontend/) ───── banks_data.json ni raw.githubusercontent.com dan o'qiydi
   │
   └─ API so'rovlari (login, ogohlantirish, portfel, P2P, kripto, AI) ──►  Render: python -m telegram_bot.bot
                                                                          ├─ aiohttp API  (/api/..., /health)
 GitHub Actions: cron-tick.yml (har ~10 daqiqa)                           ├─ Telegram webhook (/webhook)
   └─ POST /api/cron/tick  ──────────────────────────────────────────────►├─ APScheduler (postlar, alertlar)
                                                                          └─ PostgreSQL / Redis (ixtiyoriy)
```

- **Frontend** (`frontend/`) — statik, GitHub Pages butun repodan beriladi. Bank kurslari jadvali
  serverga bog'liq emas: Actions yozgan JSON faylni o'qiydi, shuning uchun Render uxlab yotsa ham ishlaydi.
- **Backend** (`backend/`) — bitta jarayon, bitta port: API + Telegram bot (webhook yoki polling).
- **Ma'lumot fayli** (`backend/banks_data.json`) — `ok`, `data` (USD/EUR/RUB bo'yicha banklar),
  `cbu`, `source`, `updated`, `history` (CBU sanasi bo'yicha 30 kun), `metals` (XAU/XAG/XPT/XPD,
  $/oz va kunlik %), `metals_updated`.

```
backend/
  telegram_bot/bot.py        kirish nuqtasi (Procfile: web: python -m telegram_bot.bot)
  telegram_bot/handlers/     /start, /help, /banklar
  backend/api_server.py      ochiq API va ilova yig'ish (create_app)
  backend/auth_handler.py    Firebase / Telegram login, user API
  backend/admin_handler.py   admin API (statistika, broadcast, kurs)
  backend/cron_handler.py    /api/cron/tick
  backend/alerts.py          kurs ogohlantirishlarini yuborish
  core/                      config, database, redis, scheduler
  scripts/fetch_banks.py     Actions skripti
  tests/                     pytest testlari
```

## Muhit o'zgaruvchilari (Render → Environment)

Lokal ishlatishda `backend/.env` fayliga yoziladi (namuna: `backend/.env.example`). Hech biri
majburiy emas — yo'q bo'lsa tegishli qism o'chadi, API esa ishlashda davom etadi.

| O'zgaruvchi | Ma'nosi |
|---|---|
| `BOT_TOKEN` | Telegram bot tokeni (@BotFather). Bo'lmasa yoki noto'g'ri bo'lsa bot o'chadi, API ishlaydi. Telegram login (initData tekshiruvi) ham shu token bilan ishlaydi. |
| `ADMIN_ID` | Admin Telegram user id. Bot `/admin` paneli va saytdagi admin bo'limi (Telegram orqali kirganda) shunga qaraydi. |
| `CHANNELS` | Avtomatik postlar uchun kanallar, vergul bilan: `@kanal,-100123...`. Bo'sh bo'lsa postlar o'chiq. |
| `WEBHOOK_URL` | Serverning ochiq manzili, masalan `https://banknews-bot.onrender.com`. Bo'lsa — webhook rejimi, bo'lmasa — polling (lokal). Render da bo'sh qolsa, Render beradigan `RENDER_EXTERNAL_URL` ishlatiladi. |
| `WEBHOOK_SECRET` | Webhook `secret_token` (faqat `A-Z a-z 0-9 _ -`, 1–256 belgi). Bo'lmasa BOT_TOKEN dan hosil qilinadi. Soxta update'lar 401 oladi. |
| `CRON_SECRET` | `/api/cron/tick` uchun maxfiy kalit (`X-Cron-Secret` sarlavhasi). Bo'sh bo'lsa endpoint 404. GitHub dagi `CRON_SECRET` bilan bir xil bo'lishi kerak. |
| `GEMINI_API_KEYS` | Gemini kalitlari, vergul bilan (quota tugasa keyingisiga o'tadi). Eski nom `GEMINI_API_KEY` ham ishlaydi. Bo'lmasa AI o'rniga ma'lumotdan tuzilgan matn qaytadi. |
| `GEMINI_MODEL` | Gemini modeli, standart `gemini-2.5-flash`. |
| `ADMIN_UIDS` | Admin Firebase uid lari, vergul bilan. |
| `ADMIN_EMAILS` | Admin emaillari, vergul bilan — faqat Firebase `email_verified=true` bo'lsa admin hisoblanadi. Kodda hech qanday email yozilmagan. |
| `CORS_ORIGINS` | Qo'shimcha ruxsat etilgan originlar, vergul bilan. Standart: `https://sherzodbekhome.github.io`, `http://localhost:*`, `http://127.0.0.1:*`. (Eski nom `ALLOWED_ORIGINS` ham qo'shiladi.) |
| `DATABASE_URL` | PostgreSQL DSN (`postgresql://user:pass@host/db`). Bo'lmasa login ishlaydi, lekin ogohlantirish/portfel/admin API `503` qaytaradi. Jadvallar avtomatik yaratiladi. |
| `REDIS_URL` | Redis manzili. Bo'sh = o'chiq (rate limit va post qulfi xotirada). |
| `FIREBASE_SERVICE_ACCOUNT` | Firebase service account — JSON matni yoki fayl yo'li. Bo'lmasa Google/Apple login `503`. (Eski nom `FIREBASE_SERVICE_ACCOUNT_JSON` ham ishlaydi.) |
| `SENTRY_DSN` | Sentry DSN — faqat berilganda xatolar Sentry ga yuboriladi. |
| `LOG_LEVEL` | `DEBUG`, `INFO` (standart), `WARNING`, `ERROR`. |

Qo'shimcha (odatda kerak emas): `SESSION_SECRET` — `tg.` sessiya tokenlarini imzolash kaliti
(standart: BOT_TOKEN dan hosil qilinadi; o'zgartirilsa barcha Telegram sessiyalari bekor bo'ladi),
`BANKS_DATA_URL` — AI tahlil o'qiydigan JSON manzili, `MINI_APP_URL`, `PORT` (standart 8080),
`BIND_HOST` (standart `0.0.0.0`; lokalda `127.0.0.1` qo'yish mumkin), `LOG_FILE`.

### Render sozlamalari

- Root directory: `backend`, start: `Procfile` (`python -m telegram_bot.bot`).
- Python versiyasi: Render `runtime.txt` ni o'qimaydi — `backend/.python-version` (3.12) faylidan
  yoki `PYTHON_VERSION` env dan oladi. `PYTHON_VERSION` o'rnatilgan bo'lsa, u ustun turadi.
- `requirements.txt` dagi versiyalar aniq (`==`) va Python 3.12 hamda 3.14 da tekshirilgan.
- Data commitlari `[skip render]` bilan — Render ular uchun qayta deploy qilmaydi.

## GitHub sozlamalari (Settings → Secrets and variables → Actions)

| Secret | Ma'nosi |
|---|---|
| `CRON_SECRET` | Render dagi `CRON_SECRET` bilan bir xil qiymat. Bo'lmasa cron-tick hech narsa qilmaydi (notice bilan yakunlanadi). |
| `BACKEND_URL` | Ixtiyoriy, standart `https://banknews-bot.onrender.com`. |

**Render bepul tarifi va cron-tick.** Bepul servis 15 daqiqa so'rovsiz qolsa uxlaydi; uxlab yotganda
kanal postlari va kurs ogohlantirishlari ketmaydi. `cron-tick.yml` har ~10 daqiqada `/api/cron/tick`
ni chaqirib servisni uyg'oq ushlaydi — bu oyiga taxminan **744 soat** sarflaydi, bepul limit esa
butun workspace uchun **750 soat**. Ya'ni shu workspace dagi boshqa bepul servislar uchun deyarli
soat qolmaydi. Agar bu ma'qul bo'lmasa, GitHub dan `CRON_SECRET` ni o'chiring: servis yana uxlaydi,
postlar va ogohlantirishlar faqat u uyg'oq paytda (masalan, kimdir saytni ochganda) ishlaydi.
O'tib ketgan post cron-tick orqali 90 daqiqa ichida yetkaziladi (DB yoki Redis bo'lsa — takrorlanmaydi).
GitHub ochiq repolarda 60 kun faollik bo'lmasa jadvalli workflow'larni o'chiradi; data commitlari
(kamida kuniga bir marta) buni oldini oladi.

## Lokal ishga tushirish

Backend (API + bot):

```powershell
cd backend
py -3.12 -m venv .venv
.venv\Scripts\pip install -r requirements.txt
copy .env.example .env      # kerakli qiymatlarni to'ldiring (bo'sh qolsa ham API ishlaydi)
.venv\Scripts\python -m telegram_bot.bot
# yoki repo ildizidan: .\run_bot.ps1
```

`http://127.0.0.1:8080/health` → `{"status": "ok", ...}`. `WEBHOOK_URL` bo'sh bo'lsa bot polling
rejimida ishlaydi (diqqat: haqiqiy token bilan polling production webhook'ini o'chiradi — lokalda
alohida test bot ishlating). `BOT_TOKEN` bo'lmasa faqat API ishlaydi.

Frontend:

```powershell
python local_server.py      # yoki .\run_frontend.ps1  →  http://127.0.0.1:3000/frontend/
```

`local_server.py` — faqat statik fayl serveri (127.0.0.1, API yo'q, maxfiy fayllarni bermaydi).
Frontendni lokal backendga ulash uchun brauzer konsolida:

```js
localStorage.setItem('bn_api_base', 'http://127.0.0.1:8080')
```

Kurslar faylini qo'lda yangilash: `cd backend && python scripts/fetch_banks.py`
(tekshiruvdan o'tmasa exit 1 va fayl o'zgarmaydi).

## Testlar

```powershell
cd backend
.venv\Scripts\pip install -r requirements-dev.txt
.venv\Scripts\python -m pytest
python -m compileall -q .
```

Testlar tarmoqsiz ishlaydi: initData imzosi (to'g'ri / soxta / muddati o'tgan), `tg.` token,
bank.uz raqam parseri va fayl tekshiruvi, CORS preflight, JSON (datetime/Decimal), auth/admin
qoidalari, cron tick, webhook `secret_token`, `/banklar` marshruti.

## API qisqacha

Ochiq: `GET /health`, `/api/rates`, `/api/banks`, `/api/crypto`, `/api/crypto/top?usd_rate=N`,
`/api/metals`, `/api/p2p?type=BUY|SELL`, `/api/ai/analyze`.

Login (`Authorization: Bearer <Firebase ID token yoki tg.… token>`):
`POST /api/auth/telegram {initData}`, `POST /api/auth/verify {token}`, `GET /api/user/me`,
`GET|POST /api/user/alerts`, `DELETE /api/user/alerts/{id}`, `GET|POST /api/user/portfolio`.

Admin: `GET /api/admin/stats`, `POST /api/admin/rate`, `POST /api/admin/broadcast` (fonda yuboradi:
`202 {ok, job_id, status, total}`), `GET /api/admin/broadcast/{job_id}` (holat: sent/failed).

Ichki: `POST /api/cron/tick` (`X-Cron-Secret`), `POST /webhook` (Telegram, `secret_token`).

Xatolar har doim `{"ok": false, "error": "..."}` ko'rinishida; DB ulanmagan bo'lsa `503`.
