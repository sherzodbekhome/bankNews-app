"""
Sozlamalar API (CONTRACT §3.1, §3.2, §3.3).

GET /api/public-config   — ochiq qiymatlar (sirlar YO'Q), 60 s kesh
GET /api/admin/settings  — guruhlangan sozlamalar + tayyorlik checklist (sir qiymati HECH QACHON qaytmaydi)
PUT /api/admin/settings  — {values:{key: value}}; sir uchun "" = o'zgarmaydi, null = o'chirish
Sirni o'zgartirish: Firebase token auth_time 15 daqiqadan yangi bo'lishi shart (tg. sessiyada talab yo'q).
"""
import asyncio
import logging
import time
from typing import Dict, Optional, Tuple

from aiohttp import web

from backend import audit
from backend import http_utils as http
from backend.admin_auth import require_admin
from backend.app_keys import BOT_KEY
from backend.auth_handler import Principal, is_env_admin, is_settings_admin
from core import config
from core.database import db
from core.settings import (
    BY_KEY,
    GROUPS,
    PUBLIC_KEYS,
    REGISTRY,
    SettingsError,
    key_source,
    normalize,
    parse,
    settings,
)

logger = logging.getLogger(__name__)

REAUTH_MAX_AGE = 15 * 60
ADMIN_KEYS = ("admin_telegram_ids", "admin_uids", "admin_emails")
MIN_SECRET_FOR_LAST4 = 12     # qisqa sirning oxirgi 4 belgisi uning katta qismini ochib qo'yadi


# ── GET ───────────────────────────────────────────────────────────────────────

def _item_view(defn) -> dict:
    raw, source = settings.resolve(defn.key)
    item = {"key": defn.key, "label": defn.label, "description": defn.description, "type": defn.type,
            "source": source, "public": defn.public}
    if defn.env:
        item["env_name"] = defn.env[0]
    if defn.type == "secret":
        item["is_set"] = bool(raw)
        item["last4"] = raw[-4:] if raw and len(raw) >= MIN_SECRET_FOR_LAST4 else None
        return item
    item["value"] = settings.get(defn.key)
    env_value = settings.env_value(defn.key)
    if env_value is not None:
        # Admin ro'yxatlarida env qiymati "o'chirib bo'lmaydigan" sifatida ko'rsatiladi
        item["env_value"] = env_value
    return item


def groups_view() -> list:
    return [
        {"key": key, "title": title, "items": [_item_view(d) for d in REGISTRY if d.group == key]}
        for key, title in GROUPS
    ]


def _check(key: str, label: str, ok: Optional[bool], hint: str, manual: bool = False) -> dict:
    item = {"key": key, "label": label, "ok": ok, "hint": hint}
    if manual:
        item["manual"] = True
    return item


def _settings_key_check() -> dict:
    broken = [d.key for d in REGISTRY if settings.is_broken(d.key)]
    source = key_source()
    if broken:
        hint = "Kalit almashgan — quyidagi sirlarni qayta kiriting: " + ", ".join(broken)
    elif source == "env":
        hint = "Sirlar shu kalit bilan shifrlanadi; uni oʻzgartirmang"
    else:
        hint = ("Hozir BOT_TOKEN dan hosil qilingan kalit ishlatilmoqda — BOT_TOKEN almashsa sirlar "
                "oʻqilmay qoladi. Render → Environment ga SETTINGS_KEY qoʻshing")
    return _check("settings_key", "SETTINGS_KEY (sirlarni shifrlash kaliti)",
                  source == "env" and not broken, hint)


def checklist() -> list:
    """Deploy darajasidagi tayyorlik (faqat o'qish) + qo'lda bajariladigan qadamlar (ok = null)."""
    return [
        _check("database_url", "DATABASE_URL (PostgreSQL)", db.available,
               "Render → Environment; boʻlmasa kirish, ogohlantirish va admin panel ishlamaydi"),
        _check("bot_token", "BOT_TOKEN", bool(config.BOT_TOKEN), "@BotFather bergan token"),
        _check("cron_secret", "CRON_SECRET", bool(config.CRON_SECRET),
               "Render va GitHub → Secrets da bir xil qiymat (ogohlantirishlar va kechikkan postlar uchun)"),
        _check("webhook_url", "WEBHOOK_URL", bool(config.WEBHOOK_URL),
               "Server manzili, masalan https://banknews-bot.onrender.com"),
        _settings_key_check(),
        _check("cors_origins", "Sayt domeni API ga ruxsat etilgan (CORS)",
               bool(config.CORS_ORIGINS or settings.get_db("cors_origins")),
               "Sozlamalar → Umumiy → Sayt domenlari (yoki env CORS_ORIGINS), masalan https://banknews.uz. "
               "Hozircha faqat GitHub Pages va localhost ruxsat etilgan"),
        _check("firebase_domains", "Firebase → Authorized domains ga sayt domenini qoʻshing", None,
               "Firebase Console → Authentication → Settings → Authorized domains", manual=True),
        _check("botfather_domain", "BotFather → /setdomain (Telegram Login uchun)", None,
               "BotFather → /setdomain → botni tanlang → sayt domeni", manual=True),
        _check("firebase_email", "Firebase → Email/Password yoqilgan", None,
               "Firebase Console → Authentication → Sign-in method → Email/Password", manual=True),
    ]


@require_admin
async def handle_settings_get(request: web.Request, principal) -> web.Response:
    await settings.refresh(force=True)
    return http.ok(groups=groups_view(), checklist=checklist())


# ── PUT ───────────────────────────────────────────────────────────────────────

def collect_changes(values: dict) -> Tuple[Optional[Dict[str, Optional[str]]], Optional[str]]:
    """(key → saqlanadigan matn yoki None, xato). Sir uchun "" — o'zgarmaydi."""
    changes: Dict[str, Optional[str]] = {}
    for key, value in values.items():
        defn = BY_KEY.get(key)
        if defn is None:
            return None, f"Nomaʼlum sozlama: {str(key)[:40]}"
        if defn.type == "secret" and value == "":
            continue
        if value is None:
            changes[key] = None
            continue
        try:
            changes[key] = normalize(key, value)
        except SettingsError as e:
            return None, f"{defn.label}: {e}"
    return changes, None


def needs_reauth(principal: Principal, now: Optional[float] = None) -> bool:
    if principal.provider == "telegram":
        return False
    now = time.time() if now is None else now
    return not principal.auth_time or now - principal.auth_time > REAUTH_MAX_AGE


def locks_out(principal: Principal, changes: dict) -> bool:
    """Sozlama orqali admin bo'lgan odam o'zini ro'yxatdan chiqarib qo'ymasin (env adminlar — har doim admin)."""
    if not any(key in changes for key in ADMIN_KEYS) or is_env_admin(principal):
        return False
    overrides = {key: parse(BY_KEY[key], changes[key] or "") for key in ADMIN_KEYS if key in changes}
    return not is_settings_admin(principal, overrides)


def _audit_details(changes: dict) -> dict:
    shown = {}
    for key, raw in changes.items():
        if BY_KEY[key].type == "secret":
            shown[key] = "o'chirildi" if raw is None else "***"
        else:
            shown[key] = None if raw is None else parse(BY_KEY[key], raw)
    return {"changed": shown}


@require_admin
async def handle_settings_put(request: web.Request, principal) -> web.Response:
    body = await http.read_json(request)
    values = (body or {}).get("values")
    if not isinstance(values, dict) or not values:
        return http.error("values obyekti kerak", 400)
    changes, problem = collect_changes(values)
    if problem:
        return http.error(problem, 400)
    if any(BY_KEY[k].type == "secret" for k in changes) and needs_reauth(principal):
        return http.error("Sirni oʻzgartirish uchun qayta kiring", 401, code="reauth_required")
    if locks_out(principal, changes):
        return http.error("Oʻzingizni admin roʻyxatidan chiqara olmaysiz", 400, code="self_lockout")
    if not changes:
        return http.ok(saved=[])
    try:
        await settings.save(changes, principal.display)
    except SettingsError as e:
        return http.error(str(e), 400)
    await audit.record(principal, "settings.update", ",".join(changes), _audit_details(changes))
    logger.info("Sozlamalar o'zgartirildi: %s (%s)", ", ".join(changes), principal.uid)
    return http.ok(saved=list(changes))


# ── Ochiq konfiguratsiya ──────────────────────────────────────────────────────

async def _bot_username(request: web.Request) -> str:
    """Sozlamada bo'lmasa — botning o'zidan (Login Widget usiz ishlamaydi)."""
    configured = settings.get("bot_username")
    bot = request.app.get(BOT_KEY)
    if configured or bot is None:
        return configured
    try:
        me = await asyncio.wait_for(bot.me(), timeout=3)
        return me.username or ""
    except Exception as e:
        logger.debug("bot.me() olinmadi: %s", type(e).__name__)
        return ""


async def handle_public_config(request: web.Request) -> web.Response:
    await settings.refresh()
    public = {key: settings.get(key) for key in PUBLIC_KEYS}
    public["bot_username"] = await _bot_username(request)
    response = http.ok(config=public)
    response.headers["Cache-Control"] = "public, max-age=60"
    return response


def register_routes(app: web.Application) -> None:
    app.router.add_get("/api/public-config", handle_public_config)
    app.router.add_get("/api/admin/settings", handle_settings_get)
    app.router.add_put("/api/admin/settings", handle_settings_put)
