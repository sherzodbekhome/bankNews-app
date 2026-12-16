"""
HTTP yordamchilari: JSON javoblar, xatolar formati va CORS middleware.

Kelishuv (CONTRACT §2): xato javobi har doim {"ok": false, "error": "<qisqa o'zbekcha>"},
mijozga hech qachon str(exception) yoki stack trace ko'rsatilmaydi.
"""
import json
import logging
import re
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Iterable, Optional

from aiohttp import web

logger = logging.getLogger(__name__)

# GitHub Pages — asosiy frontend; localhost/127.0.0.1 — lokal ishlab chiqish
DEFAULT_ORIGINS = ("https://sherzodbekhome.github.io",)
_LOCAL_ORIGIN = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d{1,5})?$")

# PUT — admin panel (sozlamalar, bank mahsulotlari) uchun
CORS_METHODS = "GET, POST, PUT, DELETE, OPTIONS"
CORS_HEADERS = "Authorization, Content-Type"

# JSON body uchun chegara (media yuklash bundan mustasno — u multipart)
MAX_JSON_BYTES = 256 * 1024


# ── JSON ──────────────────────────────────────────────────────────────────────

def json_default(value: Any) -> Any:
    """DB dan keladigan datetime/Decimal kabi turlarni JSON ga aylantiradi."""
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        # Decimal raqam bo'lib qolsin — frontend uni son sifatida ishlatadi
        return float(value)
    return str(value)


def dumps(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False, default=json_default)


def json_response(data: Any, status: int = 200) -> web.Response:
    return web.Response(text=dumps(data), status=status, content_type="application/json")


def ok(http_status: int = 200, /, **payload) -> web.Response:
    # HTTP kodi faqat pozitsion: javobda "status" maydoni bo'lishi mumkin (broadcast job, kanal posti).
    # Oldin ok(202, status="queued") TypeError berib, broadcast endpointi 500 qaytarardi
    return json_response({"ok": True, **payload}, http_status)


def error(message: str, status: int = 400, **extra) -> web.Response:
    return json_response({"ok": False, "error": message, **extra}, status)


async def read_json(request: web.Request, max_bytes: int = MAX_JSON_BYTES) -> Optional[dict]:
    """JSON obyektni o'qiydi. Noto'g'ri yoki juda katta bo'lsa None qaytaradi."""
    if request.content_length is not None and request.content_length > max_bytes:
        return None
    try:
        raw = await _read_limited(request, max_bytes)
        if raw is None:
            return None
        body = json.loads(raw.decode("utf-8") or "{}")
    except (ValueError, UnicodeDecodeError):
        return None
    return body if isinstance(body, dict) else None


async def _read_limited(request: web.Request, max_bytes: int) -> Optional[bytes]:
    """
    Body ni chegaragacha o'qiydi; oshsa None. Content-Length siz (chunked) so'rovda request.read()
    butun body ni (ilova chegarasi 52 MB gacha — broadcast videosi uchun) xotiraga olardi:
    ochiq /api/track ga bir nechta shunday so'rov Render dagi serverni xotirasiz qoldirishi mumkin edi.
    """
    if not request.can_read_body:
        # Body yo'q yoki avval o'qilgan (kesh) — aiohttp o'zi qaytaradi
        raw = await request.read()
        return raw if len(raw) <= max_bytes else None
    chunks, size = [], 0
    async for chunk in request.content.iter_chunked(64 * 1024):
        size += len(chunk)
        if size > max_bytes:
            return None
        chunks.append(chunk)
    return b"".join(chunks)


# ── CORS ──────────────────────────────────────────────────────────────────────

def is_allowed_origin(origin: str, extra: Iterable[str] = ()) -> bool:
    if not origin:
        return False
    if origin in DEFAULT_ORIGINS or origin in set(extra):
        return True
    return bool(_LOCAL_ORIGIN.match(origin))


def _cors_headers(origin: str) -> dict:
    return {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": CORS_METHODS,
        "Access-Control-Allow-Headers": CORS_HEADERS,
        "Access-Control-Max-Age": "600",
    }


def _needs_cors(path: str) -> bool:
    return path.startswith("/api/") or path == "/health"


_STATUS_MESSAGES = {
    400: "Noto'g'ri so'rov",
    401: "Avtorizatsiya talab etiladi",
    403: "Ruxsat yo'q",
    404: "Topilmadi",
    405: "Bu metod qo'llab-quvvatlanmaydi",
    413: "So'rov hajmi juda katta",
    429: "Juda ko'p so'rov, birozdan keyin urinib ko'ring",
}


def _http_error_to_json(exc: web.HTTPException) -> web.Response:
    status = exc.status
    message = _STATUS_MESSAGES.get(status, "Server xatosi" if status >= 500 else "Xato so'rov")
    return error(message, status)


def make_cors_middleware(extra_origins: Iterable[str] = ()):
    """
    Bitta middleware: OPTIONS preflight'ga auth'dan OLDIN javob beradi va
    har bir /api javobiga (xatolar ham) CORS sarlavhalarini qo'shadi.
    """
    extra = tuple(extra_origins)

    @web.middleware
    async def cors_middleware(request: web.Request, handler):
        if not _needs_cors(request.path):
            return await handler(request)

        if request.method == "OPTIONS":
            response = web.Response(status=204)
        else:
            response = await _safe_call(handler, request)

        origin = request.headers.get("Origin", "")
        if await _origin_allowed(origin, extra):
            response.headers.update(_cors_headers(origin))
        # Kesh (CDN/brauzer) turli originlar uchun javoblarni aralashtirmasin
        response.headers["Vary"] = "Origin"
        return response

    return cors_middleware


async def _origin_allowed(origin: str, extra: tuple) -> bool:
    """
    Standart + env (CORS_ORIGINS) originlar — xotiradan. Topilmasa admin panelda qo'shilgan
    domenlar (sozlama cors_origins) tekshiriladi: sayt yangi domenga ko'chsa server restartisiz ishlaydi.
    """
    if not origin:
        return False
    if is_allowed_origin(origin, extra):
        return True
    from core.settings import extra_cors_origins, settings

    await settings.refresh()
    return origin.lower() in extra_cors_origins()


async def _safe_call(handler, request: web.Request) -> web.StreamResponse:
    # Har qanday xato JSON ko'rinishida qaytadi — CORS sarlavhasi ham qo'shiladi
    try:
        return await handler(request)
    except web.HTTPException as exc:
        if exc.status < 400:
            raise
        return _http_error_to_json(exc)
    except Exception:
        logger.exception("Kutilmagan xato: %s %s", request.method, request.path)
        return error("Server xatosi", 500)
