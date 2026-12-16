"""
Admin statistikasi (CONTRACT §3.2) — 4 platforma bo'yicha nechta odam kirayapti.

GET /api/admin/overview — har platforma: online (5 daqiqa), bugun, hafta (7 kun), oy (30 kun), jami;
                          umumiy ko'rsatkichlar va 30 kunlik kunlik grafik (bo'sh kunlar 0 bilan)
GET /api/admin/online   — hozir online qurilmalar ro'yxati (≤200, yangi birinchi)
Kunlar Asia/Tashkent bo'yicha (analytics.tashkent_today).
"""
from datetime import datetime, timedelta, timezone

from aiohttp import web

from backend import http_utils as http
from backend.admin_auth import require_admin
from backend.analytics import PLATFORMS, tashkent_today
from core.database import db

ONLINE_WINDOW_MIN = 5
DAILY_DAYS = 30
ONLINE_LIMIT = 200


def _online_since() -> datetime:
    return datetime.now(timezone.utc) - timedelta(minutes=ONLINE_WINDOW_MIN)


def _empty_platforms() -> dict:
    return {p: {"online": 0, "today": 0, "week": 0, "month": 0, "total": 0} for p in PLATFORMS}


async def _visitor_counts(platforms: dict) -> int:
    """online va total (analytics_visitors); qaytaradi: umumiy online (distinct qurilma)."""
    rows = await db.fetch(
        """SELECT platform, COUNT(*) AS total, COUNT(*) FILTER (WHERE last_seen > $1) AS online
           FROM analytics_visitors GROUP BY platform""",
        _online_since(),
    )
    for row in rows:
        if row["platform"] in platforms:
            platforms[row["platform"]].update(total=row["total"], online=row["online"])
    return await db.fetchval(
        "SELECT COUNT(DISTINCT visitor_id) FROM analytics_visitors WHERE last_seen > $1", _online_since(),
    ) or 0


async def _window_counts(platforms: dict, today) -> int:
    """bugun / 7 kun / 30 kun distinct visitor (analytics_daily); qaytaradi: bugungi umumiy."""
    rows = await db.fetch(
        """SELECT platform,
                  COUNT(DISTINCT visitor_id) FILTER (WHERE day = $1) AS today,
                  COUNT(DISTINCT visitor_id) FILTER (WHERE day >= $2) AS week,
                  COUNT(DISTINCT visitor_id) AS month
           FROM analytics_daily WHERE day >= $3 AND day <= $1 GROUP BY platform""",
        today, today - timedelta(days=6), today - timedelta(days=DAILY_DAYS - 1),
    )
    for row in rows:
        if row["platform"] in platforms:
            platforms[row["platform"]].update(today=row["today"], week=row["week"], month=row["month"])
    return await db.fetchval(
        "SELECT COUNT(DISTINCT visitor_id) FROM analytics_daily WHERE day = $1", today,
    ) or 0


async def _daily_series(today) -> list:
    start = today - timedelta(days=DAILY_DAYS - 1)
    rows = await db.fetch(
        """SELECT day, platform, COUNT(*) AS n FROM analytics_daily
           WHERE day >= $1 AND day <= $2 GROUP BY day, platform""",
        start, today,
    )
    days = {start + timedelta(days=i): {p: 0 for p in PLATFORMS} for i in range(DAILY_DAYS)}
    for row in rows:
        if row["day"] in days and row["platform"] in PLATFORMS:
            days[row["day"]][row["platform"]] = row["n"]
    return [{"day": day.isoformat(), **counts} for day, counts in sorted(days.items())]


async def _totals() -> dict:
    row = await db.fetchrow(
        """SELECT
             (SELECT COUNT(*) FROM web_users) AS registered_users,
             (SELECT COUNT(*) FROM users) AS bot_users,
             (SELECT COUNT(*) FROM web_alerts WHERE active) AS active_alerts,
             (SELECT COUNT(*) FROM web_portfolios
               WHERE CASE WHEN jsonb_typeof(portfolio) = 'array'
                          THEN jsonb_array_length(portfolio) ELSE 0 END > 0) AS portfolios,
             (SELECT COUNT(*) FROM (
                SELECT uid FROM web_users WHERE blocked
                UNION SELECT 'tg:' || user_id::text FROM users WHERE blocked) b) AS blocked"""
    )
    return dict(row)


async def build_overview() -> dict:
    today = tashkent_today()
    platforms = _empty_platforms()
    online = await _visitor_counts(platforms)
    today_total = await _window_counts(platforms, today)
    totals = {"online": online, "today": today_total, **await _totals()}
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "online_window_min": ONLINE_WINDOW_MIN,
        "platforms": platforms,
        "totals": totals,
        "daily": await _daily_series(today),
    }


@require_admin
async def handle_overview(request: web.Request, principal) -> web.Response:
    return http.ok(**await build_overview())


# Kirgan foydalanuvchi: sayt hisobi (web_users) yoki faqat bot (users) — ikkalasidan biri
_ONLINE_SQL = """
SELECT v.visitor_id, v.platform, v.last_seen, v.last_path, v.device, v.lang, v.user_uid,
       COALESCE(NULLIF(w.name, ''), b.first_name) AS name, w.email,
       COALESCE(NULLIF(w.username, ''), b.username) AS username
FROM analytics_visitors v
LEFT JOIN web_users w ON w.uid = v.user_uid
LEFT JOIN users b ON v.user_uid LIKE 'tg:%' AND 'tg:' || b.user_id::text = v.user_uid
WHERE v.last_seen > $1
ORDER BY v.last_seen DESC
LIMIT $2
"""


def _online_item(row) -> dict:
    user = None
    if row["user_uid"]:
        user = {"uid": row["user_uid"], "name": row["name"] or "", "email": row["email"],
                "username": row["username"]}
    return {"visitor_id": row["visitor_id"], "platform": row["platform"], "last_seen": row["last_seen"],
            "last_path": row["last_path"], "device": row["device"], "lang": row["lang"], "user": user}


@require_admin
async def handle_online(request: web.Request, principal) -> web.Response:
    rows = await db.fetch(_ONLINE_SQL, _online_since(), ONLINE_LIMIT)
    return http.ok(items=[_online_item(r) for r in rows])


def register_routes(app: web.Application) -> None:
    app.router.add_get("/api/admin/overview", handle_overview)
    app.router.add_get("/api/admin/online", handle_online)
