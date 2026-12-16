"""
Bloklangan foydalanuvchilar (CONTRACT §2).

  • user API (/api/user/*) va login endpointlari → 403 {"code":"blocked"}
  • bot bunday foydalanuvchi xabarlariga javob bermaydi (telegram_bot/middleware.py)
  • broadcast uni o'tkazib yuboradi (core/database.py: _broadcast_where)
Har so'rovda DB ga bormaslik uchun natija 30 s keshlanadi; admin bloklaganda kesh darhol tozalanadi.
"""
import logging
import time
from typing import Dict, Optional, Tuple

from core.database import DBUnavailable, db

logger = logging.getLogger(__name__)

CACHE_TTL = 30
_MAX_CACHE = 20000
BLOCKED_MESSAGE = "Hisobingiz bloklangan"

_cache: Dict[str, Tuple[bool, float]] = {}


def clear_cache() -> None:
    _cache.clear()


def telegram_id_from_uid(uid: str) -> Optional[int]:
    """'tg:123' → 123; boshqa uid lar uchun None."""
    if not uid.startswith("tg:"):
        return None
    try:
        return int(uid[3:])
    except ValueError:
        return None


async def is_blocked(uid: str, telegram_id: Optional[int] = None) -> bool:
    """DB yo'q bo'lsa False: bloklash tekshiruvi butun API ni to'xtatib qo'ymasin."""
    if not db.available or not uid:
        return False
    hit = _cache.get(uid)
    if hit and time.monotonic() - hit[1] < CACHE_TTL:
        return hit[0]
    telegram_id = telegram_id if telegram_id is not None else telegram_id_from_uid(uid)
    try:
        blocked = bool(await db.fetchval(
            """SELECT EXISTS(SELECT 1 FROM web_users WHERE uid=$1 AND blocked)
                   OR EXISTS(SELECT 1 FROM users WHERE user_id=$2 AND blocked)""",
            uid, telegram_id,
        ))
    except DBUnavailable:
        return False
    if len(_cache) >= _MAX_CACHE:
        _cache.clear()
    _cache[uid] = (blocked, time.monotonic())
    return blocked


async def set_blocked(uid: str, blocked: bool, reason: Optional[str]) -> bool:
    """
    Sayt hisobi va bot foydalanuvchisini birga bloklaydi (bir odam — ikki jadval).
    Topilmasa False. DB xatosi → DBUnavailable.
    """
    # Blokdan chiqarilganda eski sabab qolmasin
    reason = ((reason or "").strip()[:300] or None) if blocked else None
    telegram_id = telegram_id_from_uid(uid)
    async with db.transaction() as conn:
        row = await conn.fetchrow(
            "UPDATE web_users SET blocked=$2, blocked_reason=$3 WHERE uid=$1 RETURNING telegram_id",
            uid, blocked, reason,
        )
        telegram_id = telegram_id or (row["telegram_id"] if row else None)
        bot_result = "UPDATE 0"
        if telegram_id:
            bot_result = await conn.execute(
                "UPDATE users SET blocked=$2, blocked_reason=$3 WHERE user_id=$1",
                telegram_id, blocked, reason,
            )
    clear_cache()
    return row is not None or bot_result != "UPDATE 0"
