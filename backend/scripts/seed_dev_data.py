"""
Dev ma'lumot: admin panelni haqiqiy ko'rinishdagi soxta ma'lumot bilan ishlab chiqish uchun.

Ishlatish (backend/ papkasidan):
    DATABASE_URL=postgresql://bn:bnlocal@127.0.0.1:55432/banknews python scripts/seed_dev_data.py

Nima yoziladi: ~300 qurilma 4 platformada (web, tg_miniapp, mobile, tg_bot) 30+ kun davomida,
bir nechtasi "hozir online"; ~60 sayt foydalanuvchisi (google.com / password / telegram), ~120 bot
foydalanuvchisi, bloklanganlar, ogohlantirishlar, portfellar, bank mahsulotlari, broadcastlar,
rejalashtirilgan postlar va audit yozuvlari.

Qayta ishga tushirsa bo'ladi (idempotent): har bir soxta yozuvda belgi bor (uid/visitor "seed-",
Telegram id 9100000001.., audit details.seed) — avval eski seed yozuvlari o'chiriladi, keyin yangisi
yoziladi. Haqiqiy (admin kiritgan) ma'lumotga tegilmaydi. Faqat lokal bazaga (127.0.0.1/localhost) —
boshqasiga --force bilan.
"""
import argparse
import asyncio
import json
import os
import random
import sys
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from core.database import db  # noqa: E402

TASHKENT = ZoneInfo("Asia/Tashkent")
SEED_TG_BASE = 9_100_000_000          # soxta Telegram id lar shu yerdan boshlanadi (haqiqiylari bilan to'qnashmaydi)
SEED_TG_MAX = SEED_TG_BASE + 99_999
HISTORY_DAYS = 45                     # 30 kundan uzoqroq — "jami" ko'rsatkichi "oy"dan katta bo'lsin
ADMIN_NAME = "Sinov Admin"
ADMIN_UID = "tg:777000111"
SEED_MARK = "seed"

FIRST_NAMES = ["Aziz", "Dilnoza", "Jasur", "Madina", "Sardor", "Nilufar", "Bekzod", "Gulnora", "Otabek",
               "Shahzoda", "Rustam", "Malika", "Javohir", "Zarina", "Akmal", "Kamola", "Sherzod", "Feruza",
               "Doston", "Sevara", "Ulugʻbek", "Mohira", "Islom", "Laylo", "Bobur", "Dildora", "Anvar", "Oydin",
               "Sanjar", "Nodira", "Ivan", "Olga", "Dmitriy", "Elena"]
LAST_NAMES = ["Karimov", "Rahimova", "Tursunov", "Yusupova", "Aliyev", "Nazarova", "Ergashev", "Saidova",
              "Qodirov", "Mirzayeva", "Xolmatov", "Abdullayeva", "Petrov", "Smirnova"]
WEB_PATHS = ["/uz/", "/uz/", "/uz/valyuta/usd/", "/uz/banklar/", "/uz/kalkulyator/", "/ru/", "/ru/valyuta/usd/",
             "/uz/kripto/", "/uz/metallar/", "/uz/tahlil/", "/en/", "/uz/bank/kapitalbank/", "/uz/kabinet/"]
APP_PATHS = ["#home", "#home", "#rates", "#banks", "#calc", "#crypto", "#portfolio", "#alerts", "#ai"]
BOT_PATHS = ["/start", "/banklar", "/banklar", "message", "callback", "callback", "/help"]


# ── Baza kodlashi ─────────────────────────────────────────────────────────────
# Windows dagi lokal klaster ko'pincha WIN1252 da yaratiladi: unda ʻ, kirill va emoji saqlanmaydi.
# Bunday bazada matn moslashtiriladi (ʻ → ', kirill → lotin, emoji tashlanadi); UTF8 da — asl holicha.

_PG_CODECS = {"WIN1252": "cp1252", "WIN1251": "cp1251", "LATIN1": "latin-1", "UTF8": None, "SQL_ASCII": None}
_CYRILLIC = dict(zip("абвгдеёжзийклмнопрстуфхцчшщъыьэюя",
                     ["a", "b", "v", "g", "d", "e", "yo", "zh", "z", "i", "y", "k", "l", "m", "n", "o", "p", "r",
                      "s", "t", "u", "f", "kh", "ts", "ch", "sh", "sch", "", "y", "", "e", "yu", "ya"]))
_APOSTROPHES = {"ʻ": "'", "ʼ": "'"}


def _fit_char(char: str, codec: str) -> str:
    try:
        char.encode(codec)
        return char
    except UnicodeEncodeError:
        pass
    if char in _APOSTROPHES:
        return _APOSTROPHES[char]
    latin = _CYRILLIC.get(char.lower())
    if latin is not None:
        return latin.capitalize() if char.isupper() else latin
    return ""


class Writer:
    """asyncpg ulanishi ustidan yupqa qatlam: matnli parametrlarni baza kodlashiga moslaydi."""

    def __init__(self, conn, codec):
        self.conn, self.codec = conn, codec

    def fit(self, value):
        if self.codec is None or not isinstance(value, str):
            return value
        try:
            value.encode(self.codec)
            return value
        except UnicodeEncodeError:
            return "".join(_fit_char(ch, self.codec) for ch in value).strip()

    async def execute(self, sql: str, *args):
        return await self.conn.execute(sql, *map(self.fit, args))

    async def executemany(self, sql: str, rows):
        return await self.conn.executemany(sql, [tuple(map(self.fit, row)) for row in rows])


async def server_codec(conn):
    encoding = await conn.fetchval("SHOW server_encoding")
    return _PG_CODECS.get(encoding, "ascii")


# ── Yordamchilar ──────────────────────────────────────────────────────────────

def tashkent_today() -> date:
    return datetime.now(TASHKENT).date()


def moment_on(day: date, rng: random.Random, now: datetime) -> datetime:
    """Shu Toshkent kunidagi tasodifiy vaqt (08:00–23:59), lekin hech qachon hozirdan keyin emas."""
    start = datetime.combine(day, time(0), TASHKENT)
    moment = start + timedelta(hours=rng.uniform(8, 23.99))
    if moment >= now - timedelta(minutes=6):
        # Bugun hali u vaqt kelmagan — "online emas" bo'lishi uchun kamida 6 daqiqa oldin
        moment = max(start, now - timedelta(minutes=rng.uniform(6, 240)))
    return moment.astimezone(timezone.utc)


def visit_days(rng: random.Random, today: date) -> list:
    """Qurilma kirgan kunlar: birinchi kun + qaytib kelish ehtimoli (hafta oxiri kamroq, oxirgi kunlar ko'proq)."""
    first_ago = min(HISTORY_DAYS - 1, int(rng.triangular(0, HISTORY_DAYS, 6)))
    loyalty = rng.choices([0.0, 0.08, 0.3, 0.75], weights=[40, 35, 20, 5])[0]
    days = [today - timedelta(days=first_ago)]
    for ago in range(first_ago - 1, -1, -1):
        day = today - timedelta(days=ago)
        growth = 0.7 + 0.3 * (1 - ago / HISTORY_DAYS)
        weekend = 0.75 if day.weekday() >= 5 else 1.0
        if rng.random() < loyalty * growth * weekend:
            days.append(day)
    return days


def pick_lang(rng: random.Random) -> str:
    return rng.choices(["uz", "ru", "en"], weights=[65, 30, 5])[0]


# ── Odamlar ───────────────────────────────────────────────────────────────────

def build_people(rng: random.Random) -> dict:
    """60 sayt hisobi (25 google, 20 password, 15 telegram) + 120 bot foydalanuvchisi (15 tasi o'sha telegramlar)."""
    def name():
        return f"{rng.choice(FIRST_NAMES)} {rng.choice(LAST_NAMES)}"

    google = [{"uid": f"seed-g-{i:03d}", "provider": "google.com", "name": name()} for i in range(1, 26)]
    password = [{"uid": f"seed-p-{i:03d}", "provider": "password", "name": name()} for i in range(1, 21)]
    for person in google + password:
        login = person["name"].lower().replace(" ", ".").replace("ʻ", "")
        person["email"] = f"{login}{rng.randint(1, 99)}@{rng.choice(['gmail.com', 'mail.ru', 'example.uz'])}"
    bot_users = []
    for i in range(1, 121):
        first = rng.choice(FIRST_NAMES)
        tg_id = SEED_TG_BASE + i
        bot_users.append({"user_id": tg_id, "first_name": first, "lang": pick_lang(rng),
                          "username": f"{first.lower().replace('ʻ', '')}_{i}" if rng.random() < 0.7 else None})
    telegram = [{"uid": f"tg:{u['user_id']}", "provider": "telegram", "name": u["first_name"],
                 "telegram_id": u["user_id"], "username": u["username"]} for u in bot_users[:15]]
    return {"google": google, "password": password, "telegram": telegram, "bot": bot_users}


# ── Qurilmalar va tashriflar ──────────────────────────────────────────────────

def _visitor(rng, visitor_id, platform, user_uid, today, now) -> dict:
    days = visit_days(rng, today)
    if platform == "web":
        device, paths = rng.choices(["desktop", "mobile"], weights=[55, 45])[0], WEB_PATHS
    elif platform == "tg_bot":
        device, paths = None, BOT_PATHS
    else:
        device, paths = "mobile", APP_PATHS
    daily = [(day, rng.randint(1, 4) if platform == "tg_bot" else rng.randint(1, 14)) for day in days]
    return {"visitor_id": visitor_id, "platform": platform, "user_uid": user_uid,
            "first_seen": moment_on(days[0], rng, now), "last_seen": moment_on(days[-1], rng, now),
            "last_path": rng.choice(paths), "lang": None if platform == "tg_bot" else pick_lang(rng),
            "device": device, "daily": daily}


def build_visitors(rng: random.Random, people: dict, today: date, now: datetime) -> list:
    """~300 qurilma: web 130, tg_miniapp 60, mobile 50, tg_bot 60; bir qismi kirgan foydalanuvchiga bog'langan."""
    accounts = people["google"] + people["password"]
    visitors = []
    for i in range(130):
        owner = accounts[i]["uid"] if i < len(accounts) else None
        visitors.append(_visitor(rng, f"seed-web-{i:04d}", "web", owner, today, now))
    for i in range(60):
        owner = people["telegram"][i]["uid"] if i < len(people["telegram"]) else (
            f"tg:{people['bot'][i]['user_id']}" if rng.random() < 0.5 else None)
        visitors.append(_visitor(rng, f"seed-app-{i:04d}", "tg_miniapp", owner, today, now))
    for i in range(50):
        owner = accounts[i]["uid"] if i < 12 else None
        visitors.append(_visitor(rng, f"seed-mob-{i:04d}", "mobile", owner, today, now))
    for user in people["bot"][:60]:
        uid = f"tg:{user['user_id']}"
        visitor = _visitor(rng, uid, "tg_bot", uid, today, now)
        visitor["lang"] = user["lang"] if user["lang"] in ("uz", "ru", "en") else None
        visitors.append(visitor)
    _make_some_online(rng, visitors, today, now)
    return visitors


def _make_some_online(rng, visitors, today, now) -> None:
    """Har platformadan 2–3 ta qurilma "hozir online" (oxirgi 4 daqiqa ichida)."""
    for platform, count in (("web", 3), ("tg_miniapp", 2), ("mobile", 2), ("tg_bot", 2)):
        for visitor in [v for v in visitors if v["platform"] == platform][:count]:
            if visitor["daily"][-1][0] != today:
                visitor["daily"].append((today, rng.randint(1, 5)))
            visitor["last_seen"] = now - timedelta(seconds=rng.randint(5, 230))


# ── Yozish ────────────────────────────────────────────────────────────────────

async def clear_previous_seed(conn) -> None:
    await conn.execute("DELETE FROM analytics_daily WHERE visitor_id LIKE 'seed-%' OR user_uid LIKE 'seed-%' "
                       "OR (visitor_id LIKE 'tg:91000%' AND length(visitor_id) = 13)")
    await conn.execute("DELETE FROM analytics_visitors WHERE visitor_id LIKE 'seed-%' "
                       "OR (visitor_id LIKE 'tg:91000%' AND length(visitor_id) = 13)")
    for table in ("web_alerts", "web_portfolios"):
        await conn.execute(f"DELETE FROM {table} WHERE uid LIKE 'seed-%' OR uid LIKE 'tg:91000%'")
    await conn.execute("DELETE FROM web_users WHERE uid LIKE 'seed-%' OR telegram_id BETWEEN $1 AND $2",
                       SEED_TG_BASE, SEED_TG_MAX)
    await conn.execute("DELETE FROM users WHERE user_id BETWEEN $1 AND $2", SEED_TG_BASE, SEED_TG_MAX)
    await conn.execute("DELETE FROM broadcasts WHERE id LIKE 'seed-%'")
    await conn.execute("DELETE FROM scheduled_posts WHERE created_by LIKE '%· seed'")
    await conn.execute("DELETE FROM audit_log WHERE details->>'seed' = 'true'")


async def insert_people(conn, people: dict, visitors: list, rng: random.Random, now: datetime) -> None:
    last_seen = {}
    for v in visitors:
        if v["user_uid"]:
            last_seen[v["user_uid"]] = max(last_seen.get(v["user_uid"], v["last_seen"]), v["last_seen"])
    first_seen = {}
    for v in visitors:
        if v["user_uid"]:
            first_seen[v["user_uid"]] = min(first_seen.get(v["user_uid"], v["first_seen"]), v["first_seen"])
    web_rows = []
    for person in people["google"] + people["password"] + people["telegram"]:
        created = first_seen.get(person["uid"], now - timedelta(days=rng.randint(31, 90)))
        seen = last_seen.get(person["uid"], created)
        web_rows.append((person["uid"], person.get("email"), person["name"], person["provider"],
                         person.get("telegram_id"), person.get("username"), created, seen))
    await conn.executemany(
        """INSERT INTO web_users(uid, email, name, provider, telegram_id, username, created_at, last_seen)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8)""", web_rows)
    bot_rows = []
    for user in people["bot"]:
        uid = f"tg:{user['user_id']}"
        created = first_seen.get(uid, now - timedelta(days=rng.randint(20, 120)))
        active = last_seen.get(uid, created + timedelta(days=rng.uniform(0, 10)))
        bot_rows.append((user["user_id"], user["username"], user["first_name"], user["lang"], created, min(active, now)))
    await conn.executemany(
        """INSERT INTO users(user_id, username, first_name, language_code, created_at, last_active)
           VALUES($1,$2,$3,$4,$5,$6)""", bot_rows)
    await _block_some(conn, people)


async def _block_some(conn, people: dict) -> None:
    await conn.execute("UPDATE web_users SET blocked=TRUE, blocked_reason=$2 WHERE uid=$1",
                       people["google"][4]["uid"], "Spam xabarlar")
    await conn.execute("UPDATE web_users SET blocked=TRUE, blocked_reason=$2 WHERE uid=$1",
                       people["password"][7]["uid"], "Soxta hisob")
    for user, reason in ((people["bot"][3], "Haqoratli xabarlar"), (people["bot"][90], "Reklama spam")):
        await conn.execute("UPDATE users SET blocked=TRUE, blocked_reason=$2 WHERE user_id=$1", user["user_id"], reason)
        await conn.execute("UPDATE web_users SET blocked=TRUE, blocked_reason=$2 WHERE uid=$1",
                           f"tg:{user['user_id']}", reason)


async def insert_visits(conn, visitors: list) -> None:
    await conn.executemany(
        """INSERT INTO analytics_visitors(visitor_id, platform, user_uid, first_seen, last_seen,
                                          last_path, lang, device, hits)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)""",
        [(v["visitor_id"], v["platform"], v["user_uid"], v["first_seen"], v["last_seen"], v["last_path"],
          v["lang"], v["device"], sum(h for _, h in v["daily"])) for v in visitors],
    )
    daily = [(day, v["platform"], v["visitor_id"], v["user_uid"], hits)
             for v in visitors for day, hits in dict(v["daily"]).items()]
    await conn.executemany(
        "INSERT INTO analytics_daily(day, platform, visitor_id, user_uid, hits) VALUES($1,$2,$3,$4,$5)", daily)


async def insert_alerts_and_portfolios(conn, people: dict, rng: random.Random, now: datetime) -> None:
    owners = [p["uid"] for p in people["google"][:12] + people["password"][:6] + people["telegram"][:8]]
    bases = {"USD": 12050, "EUR": 13250, "RUB": 146}
    rows = []
    for i, uid in enumerate(owners):
        currency = rng.choice(list(bases))
        threshold = round(bases[currency] * rng.uniform(0.97, 1.03), 2)
        triggered = i % 5 == 4
        rows.append((uid, currency, rng.choice(["above", "below"]), threshold, not triggered,
                     now - timedelta(days=rng.randint(1, 25)), now - timedelta(days=1) if triggered else None))
    await conn.executemany(
        """INSERT INTO web_alerts(uid, currency, direction, threshold, active, created_at, triggered_at)
           VALUES($1,$2,$3,$4,$5,$6,$7)""", rows)
    portfolios = []
    for uid in owners[:15]:
        items = [{"code": rng.choice(["USD", "EUR", "BTC", "XAU", "RUB"]), "amount": rng.randint(1, 5000),
                  "rate": rng.randint(100, 13000)} for _ in range(rng.randint(1, 6))]
        portfolios.append((uid, json.dumps(items)))
    await conn.executemany("INSERT INTO web_portfolios(uid, portfolio) VALUES($1,$2)", portfolios)


async def insert_broadcasts_and_posts(conn, now: datetime) -> None:
    broadcasts = [
        ("seed-bc-0001", "Assalomu alaykum! Bugun dollar kursi 12 050 soʻmdan oshdi. Batafsil ilovada.", "all",
         False, "done", 118, 112, 6, now - timedelta(days=12)),
        ("seed-bc-0002", "Yangi funksiya: kurs ogohlantirishlari! Kerakli kursni belgilang — bot xabar beradi.",
         "uz", True, "done", 74, 71, 3, now - timedelta(days=6)),
        ("seed-bc-0003", "Обновление: добавлены курсы 28 банков.", "ru", False, "failed", 33, 10, 2,
         now - timedelta(days=3)),
        ("seed-bc-0004", "Hafta yakuni: eng foydali banklar roʻyxati.", "all", False, "interrupted", 118, 57, 1,
         now - timedelta(hours=20)),
    ]
    await conn.executemany(
        """INSERT INTO broadcasts(id, text, lang, has_media, status, total, sent, failed, created_by,
                                  created_at, finished_at)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::timestamptz,$10::timestamptz + interval '4 minute')""",
        [(*b[:8], ADMIN_NAME, b[8]) for b in broadcasts],
    )
    author = f"{ADMIN_NAME} · {SEED_MARK}"
    posts = [
        ("📢 Bugun 15:00 da yangi AI tahlil chiqadi!", None, now + timedelta(hours=3), "pending", None, None),
        ("<b>Ertangi kurslar</b> — kanalni kuzatib boring", None, now + timedelta(days=1, hours=2), "pending", None, None),
        ("Haftalik sharh", "https://picsum.photos/seed/banknews/800/450", now + timedelta(days=3), "pending", None, None),
        ("Dollar kursi barqaror", None, now - timedelta(days=1), "sent", now - timedelta(days=1), None),
        ("Oltin narxi rekord darajada", "https://picsum.photos/seed/gold/800/450", now - timedelta(days=3),
         "sent", now - timedelta(days=3), None),
        ("Test post", None, now - timedelta(days=2), "failed", None, "Telegram rad etdi (TelegramBadRequest)"),
        ("Bekor qilingan eʼlon", None, now + timedelta(days=2), "cancelled", None, None),
    ]
    await conn.executemany(
        """INSERT INTO scheduled_posts(text, photo_url, send_at, status, sent_at, error, created_by, created_at)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8)""",
        [(*p, author, now - timedelta(days=4)) for p in posts],
    )
    slots = [(f"auto_{hhmm}_{(now.astimezone(TASHKENT).date() - timedelta(days=ago)).isoformat()}",
              datetime.combine(now.astimezone(TASHKENT).date() - timedelta(days=ago),
                               time(int(hhmm[:2]), int(hhmm[2:])), TASHKENT))
             for ago in (1, 2, 3) for hhmm in ("0900", "1500", "2100")]
    await conn.executemany("INSERT INTO channel_posts(slot, sent_at) VALUES($1,$2) ON CONFLICT DO NOTHING", slots)


async def insert_audit(conn, people: dict, now: datetime) -> None:
    def entry(action, target, details, ago):
        return (ADMIN_UID, ADMIN_NAME, action, target, json.dumps({**details, "seed": True}, ensure_ascii=False),
                now - ago)

    rows = [
        entry("settings.update", "site_name,support_telegram",
              {"changed": {"site_name": "BankNews", "support_telegram": "@BankNews_support"}}, timedelta(days=9)),
        entry("user.block", people["google"][4]["uid"], {"reason": "Spam xabarlar"}, timedelta(days=8)),
        entry("user.block", people["password"][7]["uid"], {"reason": "Soxta hisob"}, timedelta(days=7)),
        entry("user.block", f"tg:{people['bot'][3]['user_id']}", {"reason": "Haqoratli xabarlar"}, timedelta(days=5)),
        entry("bank_product.update", "1", {"bank": "Anorbank", "fields": {"rate": 25.5}}, timedelta(days=4)),
        entry("rate.set", "USD", {"buy": 12010, "sell": 12090}, timedelta(days=3)),
        entry("broadcast.create", "seed-bc-0001", {"lang": "all", "total": 118, "has_media": False}, timedelta(days=12)),
        entry("broadcast.create", "seed-bc-0004", {"lang": "all", "total": 118, "has_media": False}, timedelta(hours=20)),
        entry("channel_post.create", "1", {"send_at": "now", "has_photo": False}, timedelta(days=1)),
        entry("settings.update", "gemini_api_key", {"changed": {"gemini_api_key": "***"}}, timedelta(hours=5)),
        entry("data.refresh", "update-banks.yml", {}, timedelta(hours=2)),
    ]
    await conn.executemany(
        """INSERT INTO audit_log(actor_uid, actor_name, action, target, details, created_at)
           VALUES($1,$2,$3,$4,$5,$6)""", rows)


async def insert_reference_data(conn) -> None:
    """Admin o'zgartirgan bo'lsa ustidan yozilmaydi (ON CONFLICT DO NOTHING)."""
    await conn.executemany(
        "INSERT INTO bank_rates(currency, buy, sell) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [("USD", 12010, 12090), ("EUR", 13150, 13300), ("RUB", 142, 150)],
    )
    await conn.executemany(
        """INSERT INTO app_settings(key, value, is_secret, updated_by) VALUES($1,$2,FALSE,$3)
           ON CONFLICT DO NOTHING""",
        [("bot_username", "BankNews_Official_bot", ADMIN_NAME),
         ("channel_url", "https://t.me/BankNews_official", ADMIN_NAME),
         ("support_telegram", "@BankNews_support", ADMIN_NAME)],
    )


# ── Asosiy ────────────────────────────────────────────────────────────────────

def check_target(dsn: str, force: bool) -> None:
    host = urlparse(dsn).hostname or ""
    if host not in ("127.0.0.1", "localhost", "::1") and not force:
        sys.exit(f"Xavfsizlik: faqat lokal bazaga yoziladi (host={host}). Ishonchingiz komil bo'lsa --force.")


async def summary() -> dict:
    platforms = await db.fetch(
        "SELECT platform, COUNT(*) AS n, COUNT(*) FILTER (WHERE last_seen > NOW() - interval '5 minute') AS online "
        "FROM analytics_visitors GROUP BY platform ORDER BY platform")
    counts = await db.fetchrow(
        """SELECT (SELECT COUNT(*) FROM web_users) AS web_users, (SELECT COUNT(*) FROM users) AS bot_users,
                  (SELECT COUNT(*) FROM analytics_daily) AS daily_rows,
                  (SELECT COUNT(*) FROM web_alerts) AS alerts, (SELECT COUNT(*) FROM bank_products) AS products,
                  (SELECT COUNT(*) FROM broadcasts) AS broadcasts, (SELECT COUNT(*) FROM scheduled_posts) AS posts,
                  (SELECT COUNT(*) FROM audit_log) AS audit""")
    return {"platforms": {r["platform"]: {"visitors": r["n"], "online": r["online"]} for r in platforms},
            **dict(counts)}


async def run(dsn: str, seed: int) -> dict:
    from backend.bank_products import seed_if_empty

    await db.connect(dsn)
    if not db.available:
        sys.exit("DB ga ulanib bo'lmadi — DATABASE_URL ni tekshiring")
    rng = random.Random(seed)
    now = datetime.now(timezone.utc)
    today = tashkent_today()
    people = build_people(rng)
    visitors = build_visitors(rng, people, today, now)
    try:
        # Hammasi bitta tranzaksiyada: parallel ishlayotgan dev server yarim yozilgan holatni ko'rmaydi
        async with db.transaction() as raw_conn:
            codec = await server_codec(raw_conn)
            if codec:
                # Windows konsoli UTF8 bo'lmasligi mumkin — xabar faqat ASCII
                print(f"Ogohlantirish: baza kodlashi UTF8 emas ({codec}) - o'zbek apostrofi, kirill va emoji moslashtiriladi",
                      file=sys.stderr)
            conn = Writer(raw_conn, codec)
            await clear_previous_seed(conn)
            await insert_people(conn, people, visitors, rng, now)
            await insert_visits(conn, visitors)
            await insert_alerts_and_portfolios(conn, people, rng, now)
            await insert_broadcasts_and_posts(conn, now)
            await insert_audit(conn, people, now)
            await insert_reference_data(conn)
        await seed_if_empty()
        return await summary()
    finally:
        await db.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="BankNews dev bazasini soxta ma'lumot bilan to'ldirish")
    parser.add_argument("--dsn", default=os.getenv("DATABASE_URL", ""), help="standart: env DATABASE_URL")
    parser.add_argument("--seed", type=int, default=2026, help="tasodifiylik urug'i (bir xil natija)")
    parser.add_argument("--force", action="store_true", help="lokal bo'lmagan bazaga ham yozish")
    args = parser.parse_args()
    if not args.dsn:
        sys.exit("DATABASE_URL (yoki --dsn) kerak")
    check_target(args.dsn, args.force)
    result = asyncio.run(run(args.dsn, args.seed))
    print(json.dumps(result, ensure_ascii=False, indent=2, default=str))


if __name__ == "__main__":
    main()
