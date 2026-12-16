"""
Platformalar statistikasi (CONTRACT §1): kim, qaysi platformadan, qachon kirgan.

  POST /api/track    — sayt (web), Mini App (tg_miniapp) va mobil ilova (mobile) chaqiradi → har doim 204
  track_bot_event()  — bot middleware (tg_bot) to'g'ridan-to'g'ri chaqiradi, HTTP siz
Maxfiylik: IP saqlanmaydi — faqat visitor_id (qurilmadagi tasodifiy UUID), platforma, yo'l, til, qurilma turi.
Kirgan foydalanuvchining uid si faqat Bearer tokendan olinadi (klient yuborgan uid ga ishonilmaydi).
"""
import logging
import re
import time
from datetime import date, datetime
from typing import Dict, Optional, Tuple
from zoneinfo import ZoneInfo

from aiohttp import web

from backend import http_utils as http
from backend.auth_handler import authenticate, bearer_token
from core.database import DBUnavailable, db

logger = logging.getLogger(__name__)

TASHKENT = ZoneInfo("Asia/Tashkent")
PLATFORMS = ("web", "tg_miniapp", "mobile", "tg_bot")
CLIENT_PLATFORMS = ("web", "tg_miniapp", "mobile")
LANGS = ("uz", "ru", "en")
DEVICES = ("mobile", "desktop")
DEDUPE_SECONDS = 30
MAX_PATH = 200
_MAX_RECENT = 50000
_VISITOR_RE = re.compile(r"^[A-Za-z0-9_:-]{8,64}$")
# Bir manzildan daqiqasiga ko'pi bilan shuncha DB yozuvi: har so'rovda yangi visitor_id yuborib
# 30 s dedupe'ni chetlab o'tish (statistikani soxta to'ldirish, jadvalni shishirish) shu bilan cheklanadi.
# Mobil operatorlar (CGNAT) ortida ko'p odam bitta IP da bo'ladi — shuning uchun chegara keng
IP_LIMIT_PER_WINDOW = 300
IP_WINDOW_SECONDS = 60
_MAX_IPS = 50000

# (visitor_id, platform) → oxirgi yozilgan vaqt (monotonic). Klient har 60 s da va har sahifa
# o'tishida yuboradi — 30 s ichidagi takrorlar DB ga bormaydi
_recent: Dict[Tuple[str, str], float] = {}
# IP → (oyna boshlanishi, yozuvlar soni). Faqat xotirada va ko'pi bilan 1 daqiqa — IP saqlanmaydi (CONTRACT §1)
_ip_hits: Dict[str, Tuple[float, int]] = {}


def tashkent_today() -> date:
    """Statistika kunlari Toshkent bo'yicha: yarim tunda (UTC emas) yangi kun boshlanadi."""
    return datetime.now(TASHKENT).date()


def reset_dedupe() -> None:
    _recent.clear()
    _ip_hits.clear()


def client_ip(request: web.Request) -> str:
    """
    Render proksi ortida haqiqiy manzil X-Forwarded-For ning OXIRGI qiymatida (proksi o'zi qo'shadi);
    klient yuborgan oldingi qiymatlarga ishonilmaydi — ular bilan limitni chetlab bo'lmaydi.
    """
    forwarded = request.headers.get("X-Forwarded-For", "")
    if forwarded:
        return forwarded.rsplit(",", 1)[-1].strip()[:64]
    return request.remote or ""


def ip_allowed(ip: str, now: Optional[float] = None) -> bool:
    """True — shu IP oynadagi chegaradan oshmagan (sanog'i bittaga oshadi)."""
    now = time.monotonic() if now is None else now
    start, count = _ip_hits.get(ip, (now, 0))
    if now - start >= IP_WINDOW_SECONDS:
        start, count = now, 0
    if count >= IP_LIMIT_PER_WINDOW:
        return False
    if len(_ip_hits) >= _MAX_IPS:
        _ip_hits.clear()
    _ip_hits[ip] = (start, count + 1)
    return True


def _prune(now: float) -> None:
    for key in [k for k, ts in _recent.items() if now - ts >= DEDUPE_SECONDS]:
        _recent.pop(key, None)
    if len(_recent) >= _MAX_RECENT:
        _recent.clear()


def should_record(visitor_id: str, platform: str, now: Optional[float] = None) -> bool:
    """True — yozish kerak; False — shu (visitor, platform) 30 s ichida allaqachon yozilgan."""
    now = time.monotonic() if now is None else now
    key = (visitor_id, platform)
    last = _recent.get(key)
    if last is not None and now - last < DEDUPE_SECONDS:
        return False
    if len(_recent) >= _MAX_RECENT:
        _prune(now)
    _recent[key] = now
    return True


def parse_track(body: Optional[dict]) -> Optional[dict]:
    """Noto'g'ri visitor_id/platform → None. Ixtiyoriy maydonlar noto'g'ri bo'lsa shunchaki tashlanadi."""
    if not isinstance(body, dict):
        return None
    visitor_id, platform = body.get("visitor_id"), body.get("platform")
    if not isinstance(visitor_id, str) or not _VISITOR_RE.match(visitor_id):
        return None
    if platform not in CLIENT_PLATFORMS:
        return None
    path = body.get("path")
    lang, device = body.get("lang"), body.get("device")
    return {
        "visitor_id": visitor_id,
        "platform": platform,
        "path": path[:MAX_PATH] if isinstance(path, str) and path else None,
        "lang": lang if lang in LANGS else None,
        "device": device if device in DEVICES else None,
    }


# Ikki jadval bitta so'rovda (CTE): tarmoq aylanishi bitta, ikkalasi birga yoziladi
_RECORD_SQL = """
WITH visitor AS (
    INSERT INTO analytics_visitors(visitor_id, platform, user_uid, first_seen, last_seen,
                                   last_path, lang, device, hits)
    VALUES($1, $2, $3, NOW(), NOW(), $4, $5, $6, 1)
    ON CONFLICT (visitor_id, platform) DO UPDATE SET
        user_uid  = COALESCE(EXCLUDED.user_uid, analytics_visitors.user_uid),
        last_seen = NOW(),
        last_path = COALESCE(EXCLUDED.last_path, analytics_visitors.last_path),
        lang      = COALESCE(EXCLUDED.lang, analytics_visitors.lang),
        device    = COALESCE(EXCLUDED.device, analytics_visitors.device),
        hits      = analytics_visitors.hits + 1
    RETURNING 1
)
INSERT INTO analytics_daily(day, platform, visitor_id, user_uid, hits)
VALUES($7, $2, $1, $3, 1)
ON CONFLICT (day, platform, visitor_id) DO UPDATE SET
    user_uid = COALESCE(EXCLUDED.user_uid, analytics_daily.user_uid),
    hits     = analytics_daily.hits + 1
"""


async def record_visit(visitor_id: str, platform: str, user_uid: Optional[str] = None,
                       path: Optional[str] = None, lang: Optional[str] = None,
                       device: Optional[str] = None, day: Optional[date] = None) -> None:
    """DB xatosi → DBUnavailable (chaqiruvchi jim o'tkazib yuboradi)."""
    await db.execute(_RECORD_SQL, visitor_id, platform, user_uid, path, lang, device,
                     day or tashkent_today())


async def _request_uid(request: web.Request) -> Optional[str]:
    if not bearer_token(request):
        return None
    try:
        principal = await authenticate(request)
    except Exception as e:
        # Statistika hech qachon xato qaytarmaydi — token tekshiruvi yiqilsa ham anonim yozamiz
        logger.debug("track: token tekshirilmadi (%s)", type(e).__name__)
        return None
    return principal.uid if principal else None


async def handle_track(request: web.Request) -> web.Response:
    """POST /api/track → 204 (DB yo'q bo'lsa ham). Faqat visitor_id/platform noto'g'ri bo'lsa 400."""
    visit = parse_track(await http.read_json(request, max_bytes=4096))
    if visit is None:
        return http.error("visitor_id yoki platform noto'g'ri", 400)
    if not db.available or not should_record(visit["visitor_id"], visit["platform"]):
        return web.Response(status=204)
    if not ip_allowed(client_ip(request)):
        # Jim tashlanadi (204): klient xato ko'rsatmaydi, hujumchi esa limitni bilib olmaydi
        return web.Response(status=204)
    try:
        await record_visit(user_uid=await _request_uid(request), **visit)
    except DBUnavailable:
        pass
    return web.Response(status=204)


def _bot_lang(language_code: Optional[str]) -> Optional[str]:
    code = (language_code or "").split("-")[0].lower()
    return code if code in LANGS else None


async def track_bot_event(user_id: int, language_code: Optional[str], path: Optional[str]) -> None:
    """Bot middleware: platform tg_bot, visitor = uid = "tg:<id>" (users ro'yxatida shu uid bilan birlashadi)."""
    visitor = f"tg:{user_id}"
    if not db.available or not should_record(visitor, "tg_bot"):
        return
    try:
        await record_visit(visitor, "tg_bot", user_uid=visitor,
                           path=(path or "")[:MAX_PATH] or None, lang=_bot_lang(language_code))
    except DBUnavailable:
        pass


def register_routes(app: web.Application) -> None:
    app.router.add_post("/api/track", handle_track)
