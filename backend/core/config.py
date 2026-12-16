"""
Barcha sozlamalar muhit o'zgaruvchilaridan (env) o'qiladi.
Har bir o'zgaruvchining ma'nosi root README.md da yozilgan.
"""
import hashlib
import hmac
import os

from dotenv import load_dotenv

load_dotenv()


def _csv(name: str, default: str = "") -> list:
    """Vergul bilan ajratilgan env qiymatini toza ro'yxatga aylantiradi."""
    return [part.strip() for part in os.getenv(name, default).split(",") if part.strip()]


def _int(name: str, default: int = 0) -> int:
    # Noto'g'ri qiymat butun serverni yiqitmasligi uchun xavfsiz o'qiymiz
    try:
        return int(os.getenv(name, "").strip() or default)
    except ValueError:
        return default


BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
ADMIN_ID = _int("ADMIN_ID", 0)

# Bir nechta Gemini kalit: GEMINI_API_KEYS=k1,k2 (eski nom GEMINI_API_KEY ham qabul qilinadi)
GEMINI_API_KEYS: list = _csv("GEMINI_API_KEYS") or _csv("GEMINI_API_KEY")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "").strip() or "gemini-2.5-flash"

# Kanal(lar) — vergul bilan ajratilgan (@channel yoki -100xxx)
CHANNELS = _csv("CHANNELS")

# Admin huquqi faqat env orqali beriladi — kodda shaxsiy email saqlanmaydi
ADMIN_UIDS = frozenset(_csv("ADMIN_UIDS"))
ADMIN_EMAILS = frozenset(e.lower() for e in _csv("ADMIN_EMAILS"))

# Qo'shimcha CORS originlar (asosiylari backend/http_utils.py da).
# ALLOWED_ORIGINS — eski nom, mavjud Render sozlamalari buzilmasligi uchun
CORS_ORIGINS = _csv("CORS_ORIGINS") + _csv("ALLOWED_ORIGINS")

# PostgreSQL (asyncpg). Bo'sh bo'lsa — DB o'chiq, foydalanuvchi API 503 qaytaradi
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()

# Redis — bo'sh bo'lsa o'chiq (in-memory fallback ishlaydi)
REDIS_URL = os.getenv("REDIS_URL", "").strip()

# Firebase service account: JSON matni yoki fayl yo'li.
# FIREBASE_SERVICE_ACCOUNT_JSON — eski nom, moslik uchun qoldirildi
FIREBASE_SERVICE_ACCOUNT = (
    os.getenv("FIREBASE_SERVICE_ACCOUNT", "").strip()
    or os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
)

SENTRY_DSN = os.getenv("SENTRY_DSN", "").strip()

# Webhook (Render da to'liq URL; lokal bo'sh qoladi → polling).
# Render RENDER_EXTERNAL_URL ni o'zi beradi — WEBHOOK_URL unutilsa ham webhook rejimi yoqiladi
WEBHOOK_URL = os.getenv("WEBHOOK_URL", "").strip() or os.getenv("RENDER_EXTERNAL_URL", "").strip()
WEBHOOK_PATH = "/webhook"

# GitHub Actions cron-tick uchun maxfiy kalit. Bo'sh bo'lsa /api/cron/tick 404 qaytaradi
CRON_SECRET = os.getenv("CRON_SECRET", "").strip()

# Bank kurslari JSON fayli (Actions yangilaydi). Data commitlari Render'ni qayta deploy
# qilmaydi ([skip render]), shuning uchun eng yangi nusxa GitHub raw dan o'qiladi
BANKS_DATA_URL = os.getenv(
    "BANKS_DATA_URL",
    "https://raw.githubusercontent.com/sherzodbekhome/bankNews-app/main/backend/banks_data.json",
).strip()

MINI_APP_URL = os.getenv("MINI_APP_URL", "https://sherzodbekhome.github.io/bankNews-app/frontend/")

# Admin paneldagi sirlarni (Gemini, GitHub token...) DB da shifrlash kaliti (Fernet).
# Bo'sh bo'lsa BOT_TOKEN dan hosil qilinadi — lekin BOT_TOKEN almashsa sirlar o'qilmay qoladi
SETTINGS_KEY = os.getenv("SETTINGS_KEY", "").strip()

# "Ma'lumot manbasi" sahifasi: update-banks.yml workflow qaysi repoda (GitHub public API)
GITHUB_REPO = os.getenv("GITHUB_REPO", "sherzodbekhome/bankNews-app").strip()
GITHUB_BRANCH = os.getenv("GITHUB_BRANCH", "main").strip() or "main"
DATA_WORKFLOW = "update-banks.yml"

# Logging
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO").strip().upper() or "INFO"
LOG_FORMAT = "%(asctime)s [%(name)s] %(levelname)s %(message)s"
LOG_FILE = os.getenv("LOG_FILE", "").strip()


def _derive(label: bytes) -> str:
    # BOT_TOKEN dan bir tomonlama kalit hosil qilamiz — tokenning o'zi hech qayerga chiqmaydi
    return hmac.new(label, BOT_TOKEN.encode(), hashlib.sha256).hexdigest()


# Telegram webhook secret_token: env bo'lmasa BOT_TOKEN hash'idan olinadi
WEBHOOK_SECRET = os.getenv("WEBHOOK_SECRET", "").strip() or (
    _derive(b"banknews-webhook")[:48] if BOT_TOKEN else ""
)

# tg. sessiya tokenlarini imzolash kaliti (stateless). Env bo'lmasa BOT_TOKEN dan olinadi
SESSION_SECRET = os.getenv("SESSION_SECRET", "").strip() or (
    _derive(b"banknews-session") if BOT_TOKEN else ""
)
