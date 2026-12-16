"""Testlar backend/ papkasidan import qiladi (Render'dagi kabi: cwd = backend/)."""
import os
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

FAKE_BOT_TOKEN = "123456789:TEST-fake-token-for-unit-tests_only"
SESSION_SECRET = "unit-test-session-secret"
ADMIN_TG_ID = 42

# DB testlari alohida bazada ishlaydi (dev ma'lumotiga tegmaydi). Server yo'q bo'lsa — testlar skip
TEST_DSN = os.getenv(
    "TEST_DATABASE_URL", "postgresql://bn:bnlocal@127.0.0.1:55432/banknews_test_backend"
)
TEST_SETTINGS_KEY = "uM0zG2Q4nKqZr4f6Y0rYbH0pS5mX3wJ8a1cD7eF9gH0="
_TABLES = (
    "users, user_actions, errors, bank_rates, web_users, web_alerts, web_portfolios, channel_posts, "
    "analytics_visitors, analytics_daily, app_settings, audit_log, bank_products, broadcasts, scheduled_posts"
)
_pg_state = {"reachable": None}


@pytest.fixture
def fake_config(monkeypatch):
    """Haqiqiy .env ga bog'liq bo'lmaslik uchun kerakli sozlamalarni soxtalashtiramiz."""
    from core import config

    monkeypatch.setattr(config, "BOT_TOKEN", FAKE_BOT_TOKEN)
    monkeypatch.setattr(config, "SESSION_SECRET", SESSION_SECRET)
    monkeypatch.setattr(config, "ADMIN_ID", ADMIN_TG_ID)
    monkeypatch.setattr(config, "ADMIN_UIDS", frozenset({"firebase-admin-uid"}))
    monkeypatch.setattr(config, "ADMIN_EMAILS", frozenset({"boss@example.com"}))
    monkeypatch.setattr(config, "CRON_SECRET", "")
    monkeypatch.setattr(config, "CORS_ORIGINS", ["https://extra.example.com"])
    return config


async def _ensure_test_database() -> bool:
    """Test bazasi bo'lmasa yaratadi (server bor, baza yo'q holati). Server yo'q → False."""
    import asyncpg

    try:
        conn = await asyncpg.connect(TEST_DSN, timeout=3)
    except asyncpg.InvalidCatalogNameError:
        base, _, name = TEST_DSN.rpartition("/")
        admin = await asyncpg.connect(f"{base}/postgres", timeout=3)
        try:
            # UTF8 majburiy: Windows dagi lokal klaster standarti WIN1252 — unda ʻ, kirill va emoji saqlanmaydi,
            # production (Render) esa UTF8. Testlar productiondagi kabi ishlasin
            await admin.execute(
                f"CREATE DATABASE \"{name}\" ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0"
            )
        finally:
            await admin.close()
        return True
    except (OSError, asyncpg.PostgresError, TimeoutError):
        return False
    await conn.close()
    return True


def reset_runtime_caches() -> None:
    """Modullardagi xotira keshlari testlar orasida aralashmasin."""
    from backend import analytics, user_blocks
    from core.settings import settings

    settings.reset()
    analytics.reset_dedupe()
    user_blocks.clear_cache()
    for module_name, reset in (("backend.bank_products", "clear_cache"), ("backend.data_health", "clear_cache")):
        module = sys.modules.get(module_name)
        if module is not None and hasattr(module, reset):
            getattr(module, reset)()


@pytest.fixture
async def pg(fake_config, monkeypatch):
    """Toza test bazasiga ulangan `db` (har test oldidan barcha jadvallar tozalanadi)."""
    from core.database import db

    if _pg_state["reachable"] is None:
        _pg_state["reachable"] = await _ensure_test_database()
    if not _pg_state["reachable"]:
        pytest.skip("Test PostgreSQL mavjud emas (TEST_DATABASE_URL)")
    monkeypatch.setattr(fake_config, "SETTINGS_KEY", TEST_SETTINGS_KEY)
    await db.connect(TEST_DSN)
    if not db.available:
        pytest.skip("Test PostgreSQL ga ulanib bo'lmadi")
    await db.execute(f"TRUNCATE {_TABLES} RESTART IDENTITY")
    reset_runtime_caches()
    yield db
    reset_runtime_caches()
    await db.close()


def session_token(user_id: int, first_name: str = "Test", username: str = "") -> str:
    from backend.telegram_auth import make_session_token

    return make_session_token({"id": user_id, "first_name": first_name, "username": username}, SESSION_SECRET)


def auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
async def api(aiohttp_client, fake_config):
    from backend.api_server import create_app

    return await aiohttp_client(create_app(bot=None))
