"""
Admin: foydalanuvchilar (CONTRACT §3.2).

Foydalanuvchi = sayt hisobi (web_users) ∪ bot foydalanuvchisi (users, uid = "tg:<user_id>"),
uid bo'yicha birlashtiriladi: Mini App orqali kirgan odamning ikkala yozuvi ham "tg:<id>".
`platforms` — analytics_visitors (user_uid) + bot yozuvi bo'lsa "tg_bot".

GET  /api/admin/users?q=&platform=&status=all|active|blocked&page=1&page_size=50
GET  /api/admin/user?uid=
POST /api/admin/user/block {uid, blocked, reason?}
"""
from aiohttp import web

from backend import audit, user_blocks
from backend import http_utils as http
from backend.admin_auth import page_number, require_admin
from backend.analytics import PLATFORMS
from backend.auth_handler import is_admin_identity
from core.database import db

DEFAULT_PAGE_SIZE = 50
MAX_PAGE_SIZE = 200
STATUSES = ("all", "active", "blocked")

_MERGED_CTE = """
WITH bot AS (
    SELECT 'tg:' || user_id::text AS uid, user_id, username, first_name, created_at, last_active,
           COALESCE(blocked, FALSE) AS blocked, blocked_reason
    FROM users
),
seen AS (
    SELECT user_uid AS uid, array_agg(DISTINCT platform) AS platforms, MAX(last_seen) AS last_seen
    FROM analytics_visitors WHERE user_uid IS NOT NULL GROUP BY user_uid
),
merged AS (
    SELECT COALESCE(w.uid, b.uid) AS uid,
           COALESCE(NULLIF(w.name, ''), NULLIF(b.first_name, ''), '') AS name,
           NULLIF(w.email, '') AS email,
           COALESCE(NULLIF(w.username, ''), NULLIF(b.username, '')) AS username,
           COALESCE(w.telegram_id, b.user_id) AS telegram_id,
           COALESCE(NULLIF(w.provider, ''), 'telegram') AS provider,
           (b.user_id IS NOT NULL) AS has_bot,
           LEAST(w.created_at, b.created_at) AS created_at,
           GREATEST(w.last_seen, b.last_active, s.last_seen) AS last_seen,
           (COALESCE(w.blocked, FALSE) OR COALESCE(b.blocked, FALSE)) AS blocked,
           COALESCE(w.blocked_reason, b.blocked_reason) AS blocked_reason,
           COALESCE(s.platforms, ARRAY[]::text[]) AS seen_platforms
    FROM web_users w
    FULL OUTER JOIN bot b ON b.uid = w.uid
    LEFT JOIN seen s ON s.uid = COALESCE(w.uid, b.uid)
)
"""

_FILTER = """
WHERE ($1 = '' OR name ILIKE $1 OR email ILIKE $1 OR username ILIKE $1
       OR telegram_id::text ILIKE $1 OR uid ILIKE $1)
  AND ($2 = '' OR $2 = ANY(seen_platforms) OR ($2 = 'tg_bot' AND has_bot))
  AND ($3 = 'all' OR ($3 = 'blocked' AND blocked) OR ($3 = 'active' AND NOT blocked))
"""


def _like_pattern(q: str) -> str:
    if not q:
        return ""
    escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def _platforms(row) -> list:
    found = set(row["seen_platforms"] or [])
    if row["has_bot"]:
        found.add("tg_bot")
    return [p for p in PLATFORMS if p in found]


def user_item(row) -> dict:
    return {
        "uid": row["uid"], "name": row["name"], "email": row["email"], "username": row["username"],
        "telegram_id": row["telegram_id"], "provider": row["provider"], "platforms": _platforms(row),
        "created_at": row["created_at"], "last_seen": row["last_seen"], "blocked": row["blocked"],
        "is_admin": is_admin_identity(row["uid"], row["telegram_id"], row["email"]),
    }


def _list_params(query) -> tuple:
    """(q, platform, status, page_size) — noto'g'ri filtr qiymati e'tiborsiz (hammasi) olinadi."""
    q = (query.get("q") or "").strip()[:100]
    platform = query.get("platform") or ""
    status = query.get("status") or "all"
    try:
        page_size = int(query.get("page_size") or DEFAULT_PAGE_SIZE)
    except ValueError:
        page_size = DEFAULT_PAGE_SIZE
    return (q, platform if platform in PLATFORMS else "", status if status in STATUSES else "all",
            max(1, min(page_size, MAX_PAGE_SIZE)))


async def list_users(q: str, platform: str, status: str, page: int, page_size: int) -> dict:
    args = (_like_pattern(q), platform, status)
    total = await db.fetchval(f"{_MERGED_CTE} SELECT COUNT(*) FROM merged {_FILTER}", *args)
    rows = await db.fetch(
        f"{_MERGED_CTE} SELECT * FROM merged {_FILTER} "
        "ORDER BY last_seen DESC NULLS LAST, uid LIMIT $4 OFFSET $5",
        *args, page_size, (page - 1) * page_size,
    )
    return {"total": total or 0, "page": page, "page_size": page_size, "items": [user_item(r) for r in rows]}


@require_admin
async def handle_users(request: web.Request, principal) -> web.Response:
    q, platform, status, page_size = _list_params(request.query)
    return http.ok(**await list_users(q, platform, status, page_number(request), page_size))


# ── Bitta foydalanuvchi ───────────────────────────────────────────────────────

async def _user_alerts(uid: str) -> list:
    rows = await db.fetch(
        """SELECT id, currency, direction, threshold, active, created_at, triggered_at
           FROM web_alerts WHERE uid=$1 ORDER BY created_at DESC LIMIT 100""",
        uid,
    )
    return [{**dict(r), "threshold": float(r["threshold"])} for r in rows]


async def _portfolio_items(uid: str) -> int:
    return await db.fetchval(
        """SELECT CASE WHEN jsonb_typeof(portfolio) = 'array' THEN jsonb_array_length(portfolio) ELSE 0 END
           FROM web_portfolios WHERE uid=$1""",
        uid,
    ) or 0


async def _recent_activity(uid: str) -> list:
    rows = await db.fetch(
        """SELECT day, platform, SUM(hits)::int AS hits FROM analytics_daily
           WHERE user_uid=$1 GROUP BY day, platform ORDER BY day DESC, platform LIMIT 30""",
        uid,
    )
    return [dict(r) for r in rows]


async def get_user(uid: str):
    row = await db.fetchrow(f"{_MERGED_CTE} SELECT * FROM merged WHERE uid=$1", uid)
    if row is None:
        return None
    return {
        **user_item(row),
        "blocked_reason": row["blocked_reason"],
        "alerts": await _user_alerts(uid),
        "portfolio_items": await _portfolio_items(uid),
        "recent": await _recent_activity(uid),
    }


@require_admin
async def handle_user(request: web.Request, principal) -> web.Response:
    uid = (request.query.get("uid") or "").strip()
    if not uid or len(uid) > 200:
        return http.error("uid kerak", 400)
    user = await get_user(uid)
    if user is None:
        return http.error("Foydalanuvchi topilmadi", 404)
    return http.ok(user=user)


# ── Bloklash ──────────────────────────────────────────────────────────────────

def _parse_block(body) -> tuple:
    """(uid, blocked, reason) yoki xato matni."""
    if not isinstance(body, dict):
        return None, "JSON obyekt kerak"
    uid, blocked = body.get("uid"), body.get("blocked")
    if not isinstance(uid, str) or not uid.strip() or len(uid) > 200:
        return None, "uid kerak"
    if not isinstance(blocked, bool):
        return None, "blocked true yoki false bo'lishi kerak"
    reason = body.get("reason")
    return (uid.strip(), blocked, reason if isinstance(reason, str) else None), None


async def _target_is_admin(uid: str) -> bool:
    row = await db.fetchrow("SELECT email, telegram_id FROM web_users WHERE uid=$1", uid)
    telegram_id = (row["telegram_id"] if row else None) or user_blocks.telegram_id_from_uid(uid)
    return is_admin_identity(uid, telegram_id, row["email"] if row else None)


@require_admin
async def handle_block(request: web.Request, principal) -> web.Response:
    parsed, problem = _parse_block(await http.read_json(request))
    if problem:
        return http.error(problem, 400)
    uid, blocked, reason = parsed
    if blocked and uid == principal.uid:
        return http.error("O'zingizni bloklay olmaysiz", 400, code="self_block")
    if blocked and await _target_is_admin(uid):
        # Admin avval admin ro'yxatidan olinadi — aks holda panel qulflanib qolishi mumkin
        return http.error("Adminni bloklab bo'lmaydi", 400, code="admin_block")
    if not await user_blocks.set_blocked(uid, blocked, reason):
        return http.error("Foydalanuvchi topilmadi", 404)
    await audit.record(principal, "user.block" if blocked else "user.unblock", uid,
                       {"reason": (reason or "")[:300]} if blocked else {})
    return http.ok()


def register_routes(app: web.Application) -> None:
    app.router.add_get("/api/admin/users", handle_users)
    app.router.add_get("/api/admin/user", handle_user)
    app.router.add_post("/api/admin/user/block", handle_block)
