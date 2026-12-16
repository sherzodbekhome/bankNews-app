"""
Admin paneldan o'zgartiriladigan sozlamalar (CONTRACT §3.3).

Qiymat tartibi: DB (app_settings) → env → standart qiymat. DB qiymatlari xotirada 60 s keshlanadi,
shuning uchun `settings.get(key)` sinxron va tez (sinxron kod — AI, is_admin — ham o'qiy oladi);
kesh `await settings.refresh()` bilan yangilanadi (auth, cron tick, AI va kanal postlari oldidan).
Sirlar DB da Fernet bilan shifrlanadi: kalit env SETTINGS_KEY, bo'lmasa BOT_TOKEN dan hosil qilinadi.
Sir qiymati hech qachon logga yoki API javobiga chiqmaydi (faqat is_set va last4).
"""
import base64
import functools
import hashlib
import hmac
import logging
import os
import re
import time
from dataclasses import dataclass
from typing import Any, Dict, Iterable, List, Optional, Tuple

from core import config
from core.database import DBUnavailable, db

logger = logging.getLogger(__name__)

try:
    from cryptography.fernet import Fernet, InvalidToken
except ImportError:  # pragma: no cover — requirements.txt da bor
    Fernet = None
    InvalidToken = Exception
    logger.warning("cryptography o'rnatilmagan — sirlarni saqlab bo'lmaydi")

CACHE_TTL = 60
RETRY_AFTER_ERROR = 10          # DB xato bersa har so'rovda qayta urinmaymiz
MAX_LIST_ITEMS = 50
TEXT_LIMITS = {"text": 300, "textarea": 2000, "secret": 4096}


class SettingsError(ValueError):
    """Admin kiritgan qiymat noto'g'ri — matni foydalanuvchiga ko'rsatiladi (o'zbekcha)."""


@dataclass(frozen=True)
class SettingDef:
    key: str
    group: str
    type: str                   # text | textarea | bool | list | time-list | secret
    label: str
    description: str = ""
    env: Tuple[str, ...] = ()   # birinchisi asosiy nom (javobda env_name), qolganlari eski nomlar
    default: Any = None
    public: bool = False


GROUPS = (
    ("general", "Umumiy"),
    ("telegram", "Telegram"),
    ("admins", "Adminlar"),
    ("ai", "Sunʼiy intellekt"),
    ("integrations", "Integratsiyalar"),
)

REGISTRY: Tuple[SettingDef, ...] = (
    SettingDef("site_name", "general", "text", "Sayt nomi",
               "Sarlavhada va brauzer oynasida koʻrinadi", default="BankNews", public=True),
    SettingDef("support_telegram", "general", "text", "Yordam Telegrami",
               "@username — foydalanuvchilar savol yozadigan manzil", default="", public=True),
    SettingDef("support_email", "general", "text", "Yordam pochtasi", "", default="", public=True),
    SettingDef("maintenance_banner", "general", "textarea", "Ogohlantirish banneri",
               "Saytning yuqorisida koʻrinadi; boʻsh boʻlsa koʻrsatilmaydi", default="", public=True),
    SettingDef("cors_origins", "general", "list", "Sayt domenlari (CORS)",
               "Saytingiz manzili, masalan https://banknews.uz — shu domendan API ga soʻrov ruxsat etiladi. "
               "GitHub Pages va localhost doim ruxsat etilgan", env=("CORS_ORIGINS", "ALLOWED_ORIGINS")),
    SettingDef("bot_username", "telegram", "text", "Bot username",
               "Telegram Login Widget uchun, @ belgisisiz", default="", public=True),
    SettingDef("channel_id", "telegram", "text", "Kanal ID",
               "@kanal yoki -100…; bir nechta boʻlsa vergul bilan", env=("CHANNEL_ID", "CHANNELS"), default=""),
    SettingDef("channel_url", "telegram", "text", "Kanal havolasi", "https://t.me/…", default="", public=True),
    SettingDef("channel_auto_enabled", "telegram", "bool", "Avto-postlar yoqilgan",
               "Kurslar har kuni belgilangan vaqtda kanalga yuboriladi", default=True),
    SettingDef("channel_post_times", "telegram", "time-list", "Avto-post vaqtlari",
               "Toshkent vaqti; oxirgisi — kripto va metallar posti, qolganlari — valyuta kurslari",
               default=("09:00", "15:00", "21:00")),
    SettingDef("admin_emails", "admins", "list", "Admin pochtalari",
               "Faqat tasdiqlangan pochta bilan kirganda admin boʻladi", env=("ADMIN_EMAILS",)),
    SettingDef("admin_telegram_ids", "admins", "list", "Admin Telegram ID lari",
               "Raqamli Telegram ID", env=("ADMIN_ID",)),
    SettingDef("admin_uids", "admins", "list", "Admin Firebase UID lari", "", env=("ADMIN_UIDS",)),
    SettingDef("ai_enabled", "ai", "bool", "AI tahlil yoqilgan",
               "Oʻchirilsa saytda AI boʻlimi yashiriladi, kanal postlari AI blokisiz ketadi",
               default=True, public=True),
    SettingDef("gemini_api_key", "ai", "secret", "Gemini API kaliti",
               "Bir nechta kalit boʻlsa vergul bilan (limit tugasa keyingisiga oʻtadi)",
               env=("GEMINI_API_KEY", "GEMINI_API_KEYS")),
    SettingDef("gemini_model", "ai", "text", "Gemini modeli", "", env=("GEMINI_MODEL",),
               default="gemini-2.5-flash"),
    SettingDef("github_token", "integrations", "secret", "GitHub token",
               "Kurslarni qoʻlda yangilash uchun (Actions: write ruxsati bilan fine-grained token)"),
    SettingDef("sentry_dsn", "integrations", "secret", "Sentry DSN",
               "Xatolarni kuzatish; server qayta ishga tushganda kuchga kiradi", env=("SENTRY_DSN",)),
)

BY_KEY: Dict[str, SettingDef] = {d.key: d for d in REGISTRY}

# Env qiymati config orqali o'qiladi: u yerda eski nomlar va formatlar (ADMIN_ID raqam,
# GEMINI_API_KEYS ro'yxat) allaqachon hal qilingan — ikki joyda takrorlamaymiz
_ENV_READERS = {
    "channel_id": lambda: os.getenv("CHANNEL_ID", "") or ",".join(config.CHANNELS),
    "admin_emails": lambda: ",".join(sorted(config.ADMIN_EMAILS)),
    "admin_telegram_ids": lambda: str(config.ADMIN_ID) if config.ADMIN_ID else "",
    "admin_uids": lambda: ",".join(sorted(config.ADMIN_UIDS)),
    "cors_origins": lambda: ",".join(config.CORS_ORIGINS),
    "gemini_api_key": lambda: ",".join(config.GEMINI_API_KEYS),
    "sentry_dsn": lambda: config.SENTRY_DSN,
}
PUBLIC_KEYS = ("site_name", "bot_username", "channel_url", "support_telegram",
               "support_email", "maintenance_banner", "ai_enabled")


# ── Shifrlash ─────────────────────────────────────────────────────────────────

@functools.lru_cache(maxsize=4)
def _build_fernet(material: str, derive: bool):
    if derive:
        # BOT_TOKEN ning o'zi kalit bo'lmaydi — undan bir tomonlama 32 bayt hosil qilamiz
        raw = hmac.new(b"banknews-settings", material.encode(), hashlib.sha256).digest()
        return Fernet(base64.urlsafe_b64encode(raw))
    try:
        return Fernet(material)
    except ValueError:
        # SETTINGS_KEY Fernet formatida bo'lmasa ham ishlasin (ixtiyoriy uzun parol)
        return Fernet(base64.urlsafe_b64encode(hashlib.sha256(material.encode()).digest()))


def key_source() -> Optional[str]:
    """'env' — SETTINGS_KEY bor; 'bot_token' — BOT_TOKEN dan hosil; None — shifrlab bo'lmaydi."""
    if Fernet is None:
        return None
    if config.SETTINGS_KEY:
        return "env"
    return "bot_token" if config.BOT_TOKEN else None


def _fernet():
    source = key_source()
    if source == "env":
        return _build_fernet(config.SETTINGS_KEY, False)
    if source == "bot_token":
        return _build_fernet(config.BOT_TOKEN, True)
    return None


def encrypt(plain: str) -> str:
    fernet = _fernet()
    if fernet is None:
        raise SettingsError("Shifrlash kaliti yoʻq (SETTINGS_KEY) — sirni saqlab boʻlmaydi")
    return fernet.encrypt(plain.encode()).decode()


def decrypt(token: str) -> Optional[str]:
    """Kalit almashgan bo'lsa None — sir "o'rnatilmagan" deb ko'rinadi, server yiqilmaydi."""
    fernet = _fernet()
    if fernet is None or not token:
        return None
    try:
        return fernet.decrypt(token.encode()).decode()
    except (InvalidToken, ValueError):
        return None


# ── Qiymatlarni tekshirish ────────────────────────────────────────────────────

_TIME_RE = re.compile(r"^([01]?\d|2[0-3]):([0-5]\d)$")
_TG_NAME_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_]{4,31}$")
_CHANNEL_RE = re.compile(r"^(@[A-Za-z][A-Za-z0-9_]{4,31}|-100\d{5,15})$")
_EMAIL_RE = re.compile(r"^[^@\s,]+@[^@\s,]+\.[^@\s,]+$")
_UID_RE = re.compile(r"^[A-Za-z0-9:_.-]{1,128}$")
_MODEL_RE = re.compile(r"^[A-Za-z0-9._-]{1,80}$")
_ORIGIN_RE = re.compile(r"^https?://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d{1,5})?$")


def split_csv(value: Any) -> List[str]:
    if value is None:
        return []
    items = value if isinstance(value, (list, tuple)) else str(value).split(",")
    return [str(item).strip() for item in items if str(item).strip()]


def _check_item(pattern: re.Pattern, items: Iterable[str], message: str) -> None:
    for item in items:
        if not pattern.match(item):
            raise SettingsError(f"{message}: {item[:40]}")


def _normalize_list(key: str, value: Any) -> str:
    if not isinstance(value, (list, tuple, str)):
        raise SettingsError("Roʻyxat kerak")
    items = split_csv(value)
    if len(items) > MAX_LIST_ITEMS:
        raise SettingsError(f"Koʻpi bilan {MAX_LIST_ITEMS} ta qiymat")
    if key == "admin_telegram_ids":
        _check_item(re.compile(r"^\d{1,15}$"), items, "Telegram ID raqam boʻlishi kerak")
    elif key == "admin_emails":
        items = [item.lower() for item in items]
        _check_item(_EMAIL_RE, items, "Pochta notoʻgʻri")
    elif key == "admin_uids":
        _check_item(_UID_RE, items, "UID notoʻgʻri")
    elif key == "cors_origins":
        # Origin = sxema + domen (+ port), oxirida "/" yoki yo'l bo'lmaydi — brauzer aynan shunday yuboradi
        items = [item.lower().rstrip("/") for item in items]
        _check_item(_ORIGIN_RE, items, "Domen https://domen.uz koʻrinishida boʻlishi kerak")
    return ",".join(dict.fromkeys(items))


def _normalize_times(value: Any) -> str:
    if not isinstance(value, (list, tuple, str)):
        raise SettingsError("Vaqtlar roʻyxati kerak")
    times = set()
    for item in split_csv(value):
        match = _TIME_RE.match(item)
        if not match:
            raise SettingsError(f"Vaqt SS:DD koʻrinishida boʻlishi kerak: {item[:10]}")
        times.add(f"{int(match.group(1)):02d}:{match.group(2)}")
    if len(times) > 12:
        raise SettingsError("Kuniga koʻpi bilan 12 ta post")
    return ",".join(sorted(times))


def _normalize_bool(value: Any) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, str) and value.lower() in ("true", "false", "1", "0"):
        return "true" if value.lower() in ("true", "1") else "false"
    raise SettingsError("true yoki false boʻlishi kerak")


def _validate_text(key: str, text: str) -> str:
    if key == "site_name" and not text:
        raise SettingsError("Sayt nomi boʻsh boʻlmasligi kerak")
    if key == "bot_username" and text:
        text = text.lstrip("@")
        _check_item(_TG_NAME_RE, [text], "Bot username notoʻgʻri")
    elif key == "channel_id" and text:
        _check_item(_CHANNEL_RE, split_csv(text), "Kanal ID @nom yoki -100… boʻlishi kerak")
        text = ",".join(split_csv(text))
    elif key == "channel_url" and text and not text.startswith("https://"):
        raise SettingsError("Havola https:// bilan boshlanishi kerak")
    elif key == "support_email" and text:
        _check_item(_EMAIL_RE, [text], "Pochta notoʻgʻri")
    elif key == "support_telegram" and text and not (
        _TG_NAME_RE.match(text.lstrip("@")) or text.startswith("https://t.me/")
    ):
        raise SettingsError("@username yoki https://t.me/… boʻlishi kerak")
    elif key == "gemini_model":
        _check_item(_MODEL_RE, [text], "Model nomi notoʻgʻri")
    return text


def normalize(key: str, value: Any) -> str:
    """Admin yuborgan qiymatni DB ga yoziladigan matnga aylantiradi (xato bo'lsa SettingsError)."""
    defn = BY_KEY[key]
    if defn.type == "bool":
        return _normalize_bool(value)
    if defn.type == "list":
        return _normalize_list(key, value)
    if defn.type == "time-list":
        return _normalize_times(value)
    if not isinstance(value, str):
        raise SettingsError("Matn kerak")
    text = value.strip()
    if len(text) > TEXT_LIMITS.get(defn.type, 300):
        raise SettingsError(f"Juda uzun (koʻpi bilan {TEXT_LIMITS.get(defn.type, 300)} belgi)")
    return text if defn.type == "secret" else _validate_text(key, text)


def parse(defn: SettingDef, raw: str) -> Any:
    """DB/env dagi matn → turi bo'yicha qiymat (bool, ro'yxat yoki matn)."""
    if defn.type == "bool":
        return raw.strip().lower() in ("1", "true", "yes", "on")
    if defn.type in ("list", "time-list"):
        items = split_csv(raw)
        return [item.lower() for item in items] if defn.key == "admin_emails" else items
    return raw


def _default(defn: SettingDef) -> Any:
    if defn.type in ("list", "time-list"):
        return list(defn.default or ())
    if defn.type == "bool":
        return bool(defn.default)
    return defn.default if defn.default is not None else ""


# ── Ombor ─────────────────────────────────────────────────────────────────────

class SettingsStore:
    def __init__(self):
        self._values: Dict[str, str] = {}     # DB dagi qiymatlar (sirlar deshifrlangan, faqat xotirada)
        self._broken: set = set()             # deshifrlab bo'lmagan sirlar (kalit almashgan)
        self._loaded_at = 0.0

    def reset(self) -> None:
        """Testlar va DB qayta ulanganda — keyingi refresh DB dan qayta o'qiydi."""
        self._values, self._broken, self._loaded_at = {}, set(), 0.0

    def _fresh(self) -> bool:
        return time.monotonic() - self._loaded_at < CACHE_TTL

    async def refresh(self, force: bool = False) -> None:
        if not db.available or (not force and self._fresh()):
            return
        try:
            rows = await db.fetch("SELECT key, value, is_secret FROM app_settings")
        except DBUnavailable:
            self._loaded_at = time.monotonic() - CACHE_TTL + RETRY_AFTER_ERROR
            return
        self._apply(rows)

    def _apply(self, rows) -> None:
        values, broken = {}, set()
        for row in rows:
            key, raw = row["key"], row["value"]
            if key not in BY_KEY or raw is None:
                continue
            if row["is_secret"]:
                plain = decrypt(raw)
                if plain is None:
                    broken.add(key)
                    continue
                raw = plain
            values[key] = raw
        self._values, self._broken, self._loaded_at = values, broken, time.monotonic()

    @staticmethod
    def _env(defn: SettingDef) -> str:
        reader = _ENV_READERS.get(defn.key)
        if reader is not None:
            return reader().strip()
        for name in defn.env:
            value = os.getenv(name, "").strip()
            if value:
                return value
        return ""

    def resolve(self, key: str) -> Tuple[Optional[str], str]:
        """(matn yoki None, manba): manba 'db' | 'env' | 'default'."""
        defn = BY_KEY[key]
        if key in self._values:
            return self._values[key], "db"
        env_value = self._env(defn)
        if env_value:
            return env_value, "env"
        return None, "default"

    def get(self, key: str) -> Any:
        raw, _ = self.resolve(key)
        defn = BY_KEY[key]
        return _default(defn) if raw is None else parse(defn, raw)

    def get_db(self, key: str) -> Any:
        """Faqat DB dagi qiymat (env/standartsiz) — admin ro'yxatlari env dan alohida tekshiriladi."""
        defn = BY_KEY[key]
        return parse(defn, self._values[key]) if key in self._values else _default(defn)

    def env_value(self, key: str) -> Any:
        raw = self._env(BY_KEY[key])
        return parse(BY_KEY[key], raw) if raw else None

    def is_broken(self, key: str) -> bool:
        return key in self._broken

    async def save(self, changes: Dict[str, Optional[str]], actor: str) -> None:
        """changes: key → normalize() natijasi yoki None (o'chirish → env/standartga qaytadi)."""
        rows = []
        for key, raw in changes.items():
            secret = BY_KEY[key].type == "secret"
            rows.append((key, encrypt(raw) if (secret and raw is not None) else raw, secret))
        async with db.transaction() as conn:
            for key, value, secret in rows:
                if value is None:
                    await conn.execute("DELETE FROM app_settings WHERE key=$1", key)
                    continue
                await conn.execute(
                    """INSERT INTO app_settings(key, value, is_secret, updated_by, updated_at)
                       VALUES($1,$2,$3,$4,NOW())
                       ON CONFLICT(key) DO UPDATE
                         SET value=$2, is_secret=$3, updated_by=$4, updated_at=NOW()""",
                    key, value, secret, actor[:120],
                )
        await self.refresh(force=True)


settings = SettingsStore()


def channel_ids() -> List[str]:
    """Kanal(lar): sozlama → env CHANNEL_ID → eski CHANNELS."""
    return split_csv(settings.get("channel_id"))


def extra_cors_origins() -> List[str]:
    """Admin panelda qo'shilgan sayt domenlari (env CORS_ORIGINS middleware da alohida qo'shiladi)."""
    return settings.get_db("cors_origins")
