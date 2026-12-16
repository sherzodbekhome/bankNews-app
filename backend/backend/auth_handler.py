"""
Autentifikatsiya va foydalanuvchi API (CONTRACT §3).

Har bir user/admin endpoint `Authorization: Bearer <token>` qabul qiladi:
  • Firebase ID token (Google/Apple orqali brauzerda kirganlar)
  • "tg." bilan boshlanadigan BankNews sessiya tokeni (Telegram Mini App ichida)

POST   /api/auth/telegram        — initData → tg. token
POST   /api/auth/telegram-widget — Telegram Login Widget (sayt) → aynan shu javob
POST   /api/auth/verify          — Firebase ID token tekshiruvi
Bloklangan foydalanuvchi (admin panel) — login va user API da 403 {"code":"blocked"}.
GET    /api/user/me
GET    /api/user/alerts          POST /api/user/alerts
DELETE /api/user/alerts/{id}     DELETE /api/user/alerts (eski: body {id})
GET    /api/user/portfolio       POST /api/user/portfolio
"""
import asyncio
import functools
import json
import logging
import math
import os
from dataclasses import dataclass
from typing import Optional

from aiohttp import web

from backend import http_utils as http
from backend.telegram_auth import (
    TOKEN_PREFIX,
    InitDataError,
    display_name,
    make_session_token,
    read_session_token,
    verify_init_data,
)
from backend import user_blocks
from backend.telegram_auth import verify_login_widget
from core import config
from core.database import DBUnavailable, db
from core.settings import settings

logger = logging.getLogger(__name__)

ALERT_CURRENCIES = ("USD", "EUR", "RUB", "GBP", "CNY", "KZT", "TRY", "JPY", "CHF")
ALERT_DIRECTIONS = ("above", "below")
MAX_ALERTS_PER_USER = 20
MAX_PORTFOLIO_ITEMS = 200
MAX_PORTFOLIO_BYTES = 64 * 1024

DB_DOWN = "Ma'lumotlar bazasi vaqtincha ishlamayapti"
UNAUTHORIZED = "Avtorizatsiya talab etiladi"


# ── Principal ─────────────────────────────────────────────────────────────────

@dataclass
class Principal:
    """So'rov egasi — Firebase yoki Telegram orqali tasdiqlangan foydalanuvchi."""
    uid: str
    provider: str
    name: str = ""
    email: str = ""
    email_verified: bool = False
    photo_url: str = ""
    telegram_id: Optional[int] = None
    username: str = ""
    is_admin: bool = False
    # Firebase token qachon parol/Google bilan tasdiqlangani (epoch) — sirni o'zgartirishda
    # "yaqinda qayta kirgan" bo'lishi shart. tg. sessiyada None
    auth_time: Optional[int] = None

    @property
    def display(self) -> str:
        """Audit va "kim o'zgartirdi" ustunlari uchun odamga tushunarli nom."""
        return self.name or self.email or self.username or self.uid

    def public(self) -> dict:
        data = {"uid": self.uid, "name": self.name, "is_admin": self.is_admin}
        if self.email:
            data["email"] = self.email
        if self.telegram_id:
            data["telegram_id"] = self.telegram_id
        if self.username:
            data["username"] = self.username
        if self.photo_url:
            data["photo_url"] = self.photo_url
        return data


def _matches_admin_rules(principal: Principal, telegram_ids, uids, emails) -> bool:
    if principal.provider == "telegram":
        return bool(principal.telegram_id) and principal.telegram_id in telegram_ids
    if principal.uid in uids:
        return True
    email = (principal.email or "").lower()
    return bool(email) and principal.email_verified and email in emails


def is_env_admin(principal: Principal, admin_id: int = None, admin_uids=None, admin_emails=None) -> bool:
    """
    Env dagi adminlar (ADMIN_ID / ADMIN_UIDS / ADMIN_EMAILS) — HAR DOIM admin: panel orqali
    o'chirib bo'lmaydi, shuning uchun noto'g'ri sozlama hech kimni "qulflab" qo'ya olmaydi.
    """
    admin_id = config.ADMIN_ID if admin_id is None else admin_id
    admin_uids = config.ADMIN_UIDS if admin_uids is None else admin_uids
    admin_emails = config.ADMIN_EMAILS if admin_emails is None else admin_emails
    return _matches_admin_rules(principal, {admin_id} if admin_id else set(), admin_uids, admin_emails)


def settings_admin_lists(overrides: Optional[dict] = None) -> tuple:
    """(telegram_ids, uids, emails) — admin paneldagi ro'yxatlar (overrides: saqlanmagan yangi qiymat)."""
    # Faqat DB qiymati: env zaxirasi is_env_admin da alohida (va qat'iy) tekshiriladi
    values = {key: settings.get_db(key) for key in ("admin_telegram_ids", "admin_uids", "admin_emails")}
    values.update(overrides or {})
    telegram_ids = {int(x) for x in values["admin_telegram_ids"] if str(x).isdigit()}
    return telegram_ids, set(values["admin_uids"]), {e.lower() for e in values["admin_emails"]}


def is_settings_admin(principal: Principal, overrides: Optional[dict] = None) -> bool:
    return _matches_admin_rules(principal, *settings_admin_lists(overrides))


def compute_is_admin(
    principal: Principal,
    admin_id: int = None,
    admin_uids=None,
    admin_emails=None,
) -> bool:
    """
    CONTRACT §3.2: env adminlari (har doim) YOKI sozlamalardagi admin_telegram_ids / admin_uids /
    admin_emails (+ email_verified). Kodda hech qanday shaxsiy email yo'q.
    """
    return is_env_admin(principal, admin_id, admin_uids, admin_emails) or is_settings_admin(principal)


def is_admin_identity(uid: str, telegram_id: Optional[int], email: Optional[str]) -> bool:
    """Admin ro'yxatidagi foydalanuvchi uchun (token yo'q): saqlangan pochta tasdiqlangan deb olinadi."""
    provider = "telegram" if uid.startswith("tg:") else "firebase"
    principal = Principal(uid=uid, provider=provider, email=email or "", email_verified=True,
                          telegram_id=telegram_id)
    return compute_is_admin(principal)


# ── Firebase ──────────────────────────────────────────────────────────────────

try:
    import firebase_admin
    from firebase_admin import auth as fb_auth, credentials
    _FB_LIB = True
except ImportError:
    firebase_admin = None
    _FB_LIB = False

_fb_ready: Optional[bool] = None


def _load_firebase_credentials():
    raw = config.FIREBASE_SERVICE_ACCOUNT
    if not raw:
        return None
    if raw.lstrip().startswith("{"):
        return credentials.Certificate(json.loads(raw))
    if os.path.exists(raw):
        return credentials.Certificate(raw)
    logger.warning("FIREBASE_SERVICE_ACCOUNT fayli topilmadi")
    return None


def firebase_ready() -> bool:
    """Firebase Admin SDK ni birinchi chaqiruvda bir marta ishga tushiradi."""
    global _fb_ready
    if _fb_ready is not None:
        return _fb_ready
    _fb_ready = False
    if not _FB_LIB:
        logger.warning("firebase-admin o'rnatilmagan — Firebase login o'chiq")
        return False
    try:
        if not firebase_admin._apps:
            cred = _load_firebase_credentials()
            if cred is None:
                logger.warning("FIREBASE_SERVICE_ACCOUNT yo'q — Firebase login o'chiq")
                return False
            firebase_admin.initialize_app(cred)
        _fb_ready = True
        logger.info("Firebase Admin SDK tayyor")
    except Exception as e:
        logger.error("Firebase sozlashda xato: %s", type(e).__name__)
    return _fb_ready


async def _verify_firebase(token: str) -> Optional[Principal]:
    if not firebase_ready():
        return None
    loop = asyncio.get_running_loop()
    try:
        # verify_id_token sinxron (tarmoq + kripto) — event loop'ni to'smaslik uchun executor
        decoded = await loop.run_in_executor(None, functools.partial(fb_auth.verify_id_token, token))
    except Exception as e:
        logger.info("Firebase token rad etildi: %s", type(e).__name__)
        return None
    principal = Principal(
        uid=decoded["uid"],
        provider=(decoded.get("firebase") or {}).get("sign_in_provider", "firebase"),
        name=decoded.get("name") or "",
        email=decoded.get("email") or "",
        email_verified=bool(decoded.get("email_verified")),
        photo_url=decoded.get("picture") or "",
        auth_time=_int_or_none(decoded.get("auth_time")),
    )
    principal.is_admin = compute_is_admin(principal)
    return principal


def _int_or_none(value) -> Optional[int]:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


# ── Telegram ──────────────────────────────────────────────────────────────────

def _principal_from_session(payload: dict) -> Principal:
    telegram_id = int(payload["tid"])
    principal = Principal(
        uid=f"tg:{telegram_id}",
        provider="telegram",
        name=payload.get("n") or "",
        photo_url=payload.get("p") or "",
        telegram_id=telegram_id,
        username=payload.get("u") or "",
    )
    principal.is_admin = compute_is_admin(principal)
    return principal


def bearer_token(request: web.Request) -> str:
    header = request.headers.get("Authorization", "")
    return header[7:].strip() if header.startswith("Bearer ") else ""


async def authenticate(request: web.Request) -> Optional[Principal]:
    """Firebase ID token yoki tg. sessiya tokenini tekshiradi. Noto'g'ri bo'lsa None."""
    token = bearer_token(request)
    if not token:
        return None
    # is_admin sozlamalardagi admin ro'yxatiga ham qaraydi — kesh eskirgan bo'lsa yangilaymiz
    await settings.refresh()
    if token.startswith(TOKEN_PREFIX):
        payload = read_session_token(token, config.SESSION_SECRET)
        return _principal_from_session(payload) if payload else None
    return await _verify_firebase(token)


def blocked_response() -> web.Response:
    return http.error(user_blocks.BLOCKED_MESSAGE, 403, code="blocked")


async def is_principal_blocked(principal: Principal) -> bool:
    return await user_blocks.is_blocked(principal.uid, principal.telegram_id)


def require_user(handler):
    """Dekorator: tasdiqlanmagan so'rovga 401, bloklanganga 403, DB xatosiga 503 qaytaradi."""
    @functools.wraps(handler)
    async def wrapper(request: web.Request):
        principal = await authenticate(request)
        if principal is None:
            return http.error(UNAUTHORIZED, 401)
        if await is_principal_blocked(principal):
            return blocked_response()
        try:
            return await handler(request, principal)
        except DBUnavailable:
            return http.error(DB_DOWN, 503)
    return wrapper


# ── Login endpointlari ────────────────────────────────────────────────────────

async def _remember_telegram_user(user: dict, principal: Principal, bot_user: bool = True):
    """Telegram userni DB ga yozadi — ogohlantirish va broadcast uchun. DB yo'q bo'lsa login baribir ishlaydi."""
    try:
        await db.upsert_web_user(
            uid=principal.uid, name=principal.name, picture=principal.photo_url,
            provider="telegram", telegram_id=principal.telegram_id, username=principal.username,
        )
    except DBUnavailable:
        logger.warning("auth/telegram: DB yo'q — user saqlanmadi")
    if not bot_user:
        return
    await db.add_or_update_user(
        user_id=principal.telegram_id, username=user.get("username"),
        first_name=user.get("first_name"), language_code=user.get("language_code") or "uz",
    )


async def _telegram_session(user: dict, bot_user: bool) -> web.Response:
    """Mini App va Login Widget uchun umumiy javob: {ok, token:"tg.…", user}."""
    await settings.refresh()
    principal = Principal(
        uid=f"tg:{user['id']}", provider="telegram", name=display_name(user),
        photo_url=user.get("photo_url") or "", telegram_id=user["id"],
        username=user.get("username") or "",
    )
    principal.is_admin = compute_is_admin(principal)
    if await is_principal_blocked(principal):
        return blocked_response()
    await _remember_telegram_user(user, principal, bot_user)
    token = make_session_token(user, config.SESSION_SECRET)
    return http.ok(token=token, user=principal.public())


def _telegram_login_ready() -> bool:
    return bool(config.BOT_TOKEN and config.SESSION_SECRET)


async def handle_auth_telegram(request: web.Request) -> web.Response:
    """POST /api/auth/telegram  body {initData} → {ok, token, user}"""
    if not _telegram_login_ready():
        return http.error("Telegram login sozlanmagan", 503)
    body = await http.read_json(request)
    init_data = (body or {}).get("initData")
    if not isinstance(init_data, str) or not init_data or len(init_data) > 8192:
        return http.error("initData kerak", 400)
    try:
        user = verify_init_data(init_data, config.BOT_TOKEN)
    except InitDataError as e:
        logger.info("initData rad etildi: %s", e.reason)
        return http.error("Telegram ma'lumotlari tasdiqlanmadi", 401)
    return await _telegram_session(user, bot_user=True)


async def handle_auth_telegram_widget(request: web.Request) -> web.Response:
    """
    POST /api/auth/telegram-widget  body = Login Widget maydonlari → /api/auth/telegram bilan bir xil javob.
    Widget orqali kirgan odam botga /start bosmagan bo'lishi mumkin — shuning uchun u bot `users`
    jadvaliga (broadcast ro'yxatiga) yozilmaydi, faqat sayt hisobi saqlanadi.
    """
    if not _telegram_login_ready():
        return http.error("Telegram login sozlanmagan", 503)
    body = await http.read_json(request, max_bytes=8192)
    if not body:
        return http.error("Telegram ma'lumotlari kerak", 400)
    try:
        user = verify_login_widget(body, config.BOT_TOKEN)
    except InitDataError as e:
        logger.info("Login Widget rad etildi: %s", e.reason)
        return http.error("Telegram ma'lumotlari tasdiqlanmadi", 401)
    return await _telegram_session(user, bot_user=False)


async def handle_auth_verify(request: web.Request) -> web.Response:
    """POST /api/auth/verify  body {token: <Firebase ID token>} → {ok, user}"""
    body = await http.read_json(request)
    token = (body or {}).get("token") or bearer_token(request)
    if not isinstance(token, str) or not token:
        return http.error("token kerak", 400)
    if not firebase_ready():
        return http.error("Firebase login sozlanmagan", 503)
    await settings.refresh()
    principal = await _verify_firebase(token)
    if principal is None:
        return http.error("Token noto'g'ri yoki muddati o'tgan", 401)
    if await is_principal_blocked(principal):
        return blocked_response()
    try:
        await db.upsert_web_user(
            uid=principal.uid, email=principal.email, name=principal.name,
            picture=principal.photo_url, provider=principal.provider,
        )
    except DBUnavailable:
        logger.warning("auth/verify: DB yo'q — user saqlanmadi")
    return http.ok(user=principal.public())


@require_user
async def handle_user_me(request: web.Request, principal: Principal) -> web.Response:
    """GET /api/user/me — token ichidagi ma'lumot; DB bo'lsa telegram bog'lanishi qo'shiladi."""
    user = principal.public()
    if db.available and "telegram_id" not in user:
        try:
            row = await db.get_web_user(principal.uid)
        except DBUnavailable:
            row = None  # profil tokenning o'zidan ham yetarli — DB xatosi javobni to'smasin
        if row and row.get("telegram_id"):
            user["telegram_id"] = row["telegram_id"]
    return http.ok(user=user)


# ── Ogohlantirishlar ──────────────────────────────────────────────────────────

async def _telegram_linked(principal: Principal) -> bool:
    if principal.telegram_id:
        return True
    row = await db.get_web_user(principal.uid)
    return bool(row and row.get("telegram_id"))


def parse_alert(body: Optional[dict]):
    """(alert, None) yoki (None, xato matni) qaytaradi."""
    if not isinstance(body, dict):
        return None, "JSON obyekt kerak"
    currency = str(body.get("currency") or "").upper().strip()
    if currency not in ALERT_CURRENCIES:
        return None, "Valyuta noto'g'ri"
    direction = str(body.get("direction") or "above").lower().strip()
    if direction not in ALERT_DIRECTIONS:
        return None, "direction 'above' yoki 'below' bo'lishi kerak"
    try:
        threshold = float(body.get("threshold"))
    except (TypeError, ValueError):
        return None, "threshold raqam bo'lishi kerak"
    if not math.isfinite(threshold) or threshold <= 0 or threshold > 1e9:
        return None, "threshold musbat raqam bo'lishi kerak"
    return {"currency": currency, "direction": direction, "threshold": threshold}, None


@require_user
async def handle_alerts_list(request: web.Request, principal: Principal) -> web.Response:
    alerts = await db.get_user_alerts(principal.uid)
    return http.ok(alerts=alerts, telegram_linked=await _telegram_linked(principal))


@require_user
async def handle_alerts_create(request: web.Request, principal: Principal) -> web.Response:
    alert, problem = parse_alert(await http.read_json(request))
    if problem:
        return http.error(problem, 400)
    if await db.count_user_alerts(principal.uid) >= MAX_ALERTS_PER_USER:
        return http.error(f"Ko'pi bilan {MAX_ALERTS_PER_USER} ta ogohlantirish qo'yish mumkin", 400)
    alert_id = await db.add_user_alert(principal.uid, **alert)
    return http.ok(id=alert_id)


def _alert_id(value) -> Optional[int]:
    try:
        alert_id = int(value)
    except (TypeError, ValueError):
        return None
    return alert_id if alert_id > 0 else None


async def _delete_alert(principal: Principal, raw_id) -> web.Response:
    alert_id = _alert_id(raw_id)
    if alert_id is None:
        return http.error("id noto'g'ri", 400)
    if not await db.delete_user_alert(principal.uid, alert_id):
        return http.error("Ogohlantirish topilmadi", 404)
    return http.ok()


@require_user
async def handle_alert_delete_by_id(request: web.Request, principal: Principal) -> web.Response:
    """DELETE /api/user/alerts/{id}"""
    return await _delete_alert(principal, request.match_info.get("alert_id"))


@require_user
async def handle_alert_delete_legacy(request: web.Request, principal: Principal) -> web.Response:
    """DELETE /api/user/alerts  body {id} — eski frontend uchun."""
    body = await http.read_json(request)
    return await _delete_alert(principal, (body or {}).get("id"))


# ── Portfel ───────────────────────────────────────────────────────────────────

@require_user
async def handle_portfolio_get(request: web.Request, principal: Principal) -> web.Response:
    saved = await db.get_web_portfolio(principal.uid)
    return http.ok(portfolio=saved["portfolio"], updated_at=saved["updated_at"])


@require_user
async def handle_portfolio_save(request: web.Request, principal: Principal) -> web.Response:
    body = await http.read_json(request, max_bytes=MAX_PORTFOLIO_BYTES + 1024)
    if body is None:
        return http.error("Portfel juda katta yoki JSON noto'g'ri", 400)
    portfolio = body.get("portfolio")
    if not isinstance(portfolio, list):
        return http.error("portfolio massiv bo'lishi kerak", 400)
    if len(portfolio) > MAX_PORTFOLIO_ITEMS:
        return http.error(f"Ko'pi bilan {MAX_PORTFOLIO_ITEMS} ta element", 400)
    if len(json.dumps(portfolio, ensure_ascii=False).encode()) > MAX_PORTFOLIO_BYTES:
        return http.error("Portfel 64 KB dan oshmasligi kerak", 400)
    await db.save_web_portfolio(principal.uid, portfolio)
    return http.ok()


def register_routes(app: web.Application) -> None:
    app.router.add_post("/api/auth/telegram", handle_auth_telegram)
    app.router.add_post("/api/auth/telegram-widget", handle_auth_telegram_widget)
    app.router.add_post("/api/auth/verify", handle_auth_verify)
    app.router.add_get("/api/user/me", handle_user_me)
    app.router.add_get("/api/user/alerts", handle_alerts_list)
    app.router.add_post("/api/user/alerts", handle_alerts_create)
    app.router.add_delete("/api/user/alerts", handle_alert_delete_legacy)
    app.router.add_delete(r"/api/user/alerts/{alert_id}", handle_alert_delete_by_id)
    app.router.add_get("/api/user/portfolio", handle_portfolio_get)
    app.router.add_post("/api/user/portfolio", handle_portfolio_save)
