"""Testlar backend/ papkasidan import qiladi (Render'dagi kabi: cwd = backend/)."""
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

FAKE_BOT_TOKEN = "123456789:TEST-fake-token-for-unit-tests_only"


@pytest.fixture
def fake_config(monkeypatch):
    """Haqiqiy .env ga bog'liq bo'lmaslik uchun kerakli sozlamalarni soxtalashtiramiz."""
    from core import config

    monkeypatch.setattr(config, "BOT_TOKEN", FAKE_BOT_TOKEN)
    monkeypatch.setattr(config, "SESSION_SECRET", "unit-test-session-secret")
    monkeypatch.setattr(config, "ADMIN_ID", 42)
    monkeypatch.setattr(config, "ADMIN_UIDS", frozenset({"firebase-admin-uid"}))
    monkeypatch.setattr(config, "ADMIN_EMAILS", frozenset({"boss@example.com"}))
    monkeypatch.setattr(config, "CRON_SECRET", "")
    monkeypatch.setattr(config, "CORS_ORIGINS", ["https://extra.example.com"])
    return config
