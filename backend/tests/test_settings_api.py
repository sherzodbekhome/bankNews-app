"""Sozlamalar (CONTRACT §3.2–3.3): shifrlash, sir faqat yoziladi, reauth, qulflanishdan himoya, audit."""
import time

import pytest

from tests.conftest import ADMIN_TG_ID, auth_header, session_token

ADMIN = auth_header(session_token(ADMIN_TG_ID, "Admin"))
GEMINI_KEY = "AIzaSy-test-secret-value-1234"


def _items(body) -> dict:
    return {item["key"]: item for group in body["groups"] for item in group["items"]}


async def _put(api, values, headers=ADMIN):
    response = await api.put("/api/admin/settings", json={"values": values}, headers=headers)
    return response.status, await response.json()


async def test_settings_get_shape_and_sources(pg, api, fake_config, monkeypatch):
    monkeypatch.setattr(fake_config, "GEMINI_API_KEYS", ["env-gemini-key-abcdef-9876"])
    response = await api.get("/api/admin/settings", headers=ADMIN)
    assert response.status == 200
    body = await response.json()
    assert [g["key"] for g in body["groups"]] == ["general", "telegram", "admins", "ai", "integrations"]
    items = _items(body)
    assert items["site_name"]["value"] == "BankNews" and items["site_name"]["source"] == "default"
    assert items["site_name"]["public"] is True
    assert items["channel_post_times"]["value"] == ["09:00", "15:00", "21:00"]
    assert items["channel_auto_enabled"]["value"] is True
    assert items["admin_telegram_ids"]["source"] == "env" and items["admin_telegram_ids"]["env_name"] == "ADMIN_ID"
    assert items["admin_telegram_ids"]["env_value"] == [str(ADMIN_TG_ID)]
    gemini = items["gemini_api_key"]
    assert gemini["is_set"] is True and gemini["last4"] == "9876" and gemini["source"] == "env"
    assert "value" not in gemini
    assert "env-gemini-key" not in await response.text()                   # sir hech qachon qaytmaydi
    checklist = {c["key"]: c for c in body["checklist"]}
    assert checklist["database_url"]["ok"] is True
    assert checklist["settings_key"]["ok"] is True
    assert checklist["botfather_domain"]["ok"] is None and checklist["botfather_domain"]["manual"] is True


async def test_settings_put_non_secret_and_public_config(pg, api):
    status, body = await _put(api, {"site_name": "  BankNews Pro ", "channel_post_times": "9:00, 18:30,09:00",
                                    "ai_enabled": False, "support_telegram": "@banknews_help",
                                    "bot_username": "@BankNews_Official_bot"})
    assert status == 200 and sorted(body["saved"]) == sorted(
        ["site_name", "channel_post_times", "ai_enabled", "support_telegram", "bot_username"])
    items = _items(await (await api.get("/api/admin/settings", headers=ADMIN)).json())
    assert items["site_name"]["value"] == "BankNews Pro" and items["site_name"]["source"] == "db"
    assert items["channel_post_times"]["value"] == ["09:00", "18:30"]

    public = await api.get("/api/public-config")
    config = (await public.json())["config"]
    assert config == {"site_name": "BankNews Pro", "bot_username": "BankNews_Official_bot",
                      "channel_url": "", "support_telegram": "@banknews_help", "support_email": "",
                      "maintenance_banner": "", "ai_enabled": False}
    assert "max-age=60" in public.headers["Cache-Control"]

    # null — standart qiymatga qaytaradi
    await _put(api, {"site_name": None})
    assert (await (await api.get("/api/public-config")).json())["config"]["site_name"] == "BankNews"

    audit = await pg.fetch("SELECT action, details FROM audit_log ORDER BY id")
    assert [r["action"] for r in audit] == ["settings.update", "settings.update"]


async def test_public_config_without_db_uses_defaults(api):
    body = await (await api.get("/api/public-config")).json()
    assert body["ok"] is True and body["config"]["site_name"] == "BankNews" and body["config"]["ai_enabled"] is True


@pytest.mark.parametrize("values", [
    {"unknown_key": 1},
    {"channel_post_times": ["25:00"]},
    {"admin_emails": ["not-an-email"]},
    {"admin_telegram_ids": ["abc"]},
    {"site_name": ""},
    {"ai_enabled": "maybe"},
    {"channel_id": "my channel"},
    {"channel_url": "http://t.me/x"},
])
async def test_settings_validation(pg, api, values):
    status, body = await _put(api, values)
    assert status == 400 and body["ok"] is False and body["error"]


async def test_secret_is_encrypted_and_write_only(pg, api):
    from core.settings import decrypt, settings

    status, body = await _put(api, {"gemini_api_key": GEMINI_KEY})
    assert status == 200 and body["saved"] == ["gemini_api_key"]
    row = await pg.fetchrow("SELECT value, is_secret FROM app_settings WHERE key='gemini_api_key'")
    assert row["is_secret"] is True and GEMINI_KEY not in row["value"]
    assert decrypt(row["value"]) == GEMINI_KEY
    assert settings.get("gemini_api_key") == GEMINI_KEY

    response = await api.get("/api/admin/settings", headers=ADMIN)
    assert GEMINI_KEY not in await response.text()
    item = _items(await response.json())["gemini_api_key"]
    assert item == {**item, "is_set": True, "last4": "1234", "source": "db"}

    # "" — o'zgarmaydi; null — o'chiriladi
    status, body = await _put(api, {"gemini_api_key": ""})
    assert status == 200 and body["saved"] == []
    assert settings.get("gemini_api_key") == GEMINI_KEY
    await _put(api, {"gemini_api_key": None})
    assert await pg.fetchval("SELECT COUNT(*) FROM app_settings WHERE key='gemini_api_key'") == 0

    audit = await pg.fetch("SELECT details::text AS d FROM audit_log")
    assert all(GEMINI_KEY not in r["d"] for r in audit)


async def test_secret_with_rotated_key_is_reported(pg, api, fake_config, monkeypatch):
    from core.settings import settings

    await _put(api, {"github_token": "ghp_token_value_123456789"})
    monkeypatch.setattr(fake_config, "SETTINGS_KEY", "another-key-entirely")
    settings.reset()
    body = await (await api.get("/api/admin/settings", headers=ADMIN)).json()
    assert _items(body)["github_token"]["is_set"] is False
    check = {c["key"]: c for c in body["checklist"]}["settings_key"]
    assert check["ok"] is False and "github_token" in check["hint"]


def _firebase_admin(monkeypatch, auth_age_seconds: int, uid: str = "firebase-admin-uid"):
    from backend import auth_handler

    async def fake_verify(token):
        principal = auth_handler.Principal(uid=uid, provider="google.com", name="Boss",
                                           email="boss@example.com", email_verified=True,
                                           auth_time=int(time.time()) - auth_age_seconds)
        principal.is_admin = auth_handler.compute_is_admin(principal)
        return principal

    monkeypatch.setattr(auth_handler, "_verify_firebase", fake_verify)
    return auth_header("firebase-id-token")


async def test_secret_change_requires_recent_firebase_login(pg, api, monkeypatch):
    stale = _firebase_admin(monkeypatch, auth_age_seconds=20 * 60)
    status, body = await _put(api, {"github_token": "ghp_abcdefghijklmnop"}, headers=stale)
    assert status == 401 and body["code"] == "reauth_required"
    assert await pg.fetchval("SELECT COUNT(*) FROM app_settings") == 0
    # sir bo'lmagan sozlama — reauth shart emas
    status, _ = await _put(api, {"support_email": "help@example.com"}, headers=stale)
    assert status == 200

    fresh = _firebase_admin(monkeypatch, auth_age_seconds=60)
    status, _ = await _put(api, {"github_token": "ghp_abcdefghijklmnop"}, headers=fresh)
    assert status == 200


async def test_env_admin_cannot_be_locked_out(pg, api):
    status, _ = await _put(api, {"admin_telegram_ids": [], "admin_uids": [], "admin_emails": []})
    assert status == 200
    assert (await api.get("/api/admin/overview", headers=ADMIN)).status == 200    # env ADMIN_ID — har doim


async def test_settings_admin_lists_grant_access_and_block_self_removal(pg, api):
    newcomer = auth_header(session_token(7777, "Yangi admin"))
    assert (await api.get("/api/admin/overview", headers=newcomer)).status == 403
    status, _ = await _put(api, {"admin_telegram_ids": ["7777"]})
    assert status == 200
    assert (await api.get("/api/admin/overview", headers=newcomer)).status == 200

    status, body = await _put(api, {"admin_telegram_ids": ["8888"]}, headers=newcomer)
    assert status == 400 and body["code"] == "self_lockout"
    status, _ = await _put(api, {"admin_telegram_ids": ["7777", "8888"]}, headers=newcomer)
    assert status == 200


async def test_settings_require_admin(pg, api):
    assert (await api.get("/api/admin/settings")).status == 401
    user = auth_header(session_token(5))
    assert (await api.get("/api/admin/settings", headers=user)).status == 403
    status, _ = await _put(api, {"site_name": "x"}, headers=user)
    assert status == 403


async def test_audit_endpoint(pg, api):
    await _put(api, {"support_email": "help@example.com"})
    body = await (await api.get("/api/admin/audit", headers=ADMIN)).json()
    assert body["ok"] is True and len(body["items"]) == 1
    entry = body["items"][0]
    assert entry["action"] == "settings.update" and entry["actor_uid"] == f"tg:{ADMIN_TG_ID}"
    assert entry["actor_name"] == "Admin"
    assert entry["details"] == {"changed": {"support_email": "help@example.com"}}


# ── Sozlamani o'qiydigan kod: AI va kanal ─────────────────────────────────────

async def test_ai_reads_settings(pg, api):
    from telegram_bot.ai_analyzer import current_ai_config, get_ai_analyzer

    await _put(api, {"gemini_api_key": "key-one-aaaaaaaa,key-two-bbbbbbbb", "gemini_model": "gemini-2.5-pro"})
    assert current_ai_config() == (("key-one-aaaaaaaa", "key-two-bbbbbbbb"), "gemini-2.5-pro")
    first = get_ai_analyzer()
    await _put(api, {"ai_enabled": False})
    assert current_ai_config() == ((), "gemini-2.5-pro")
    second = get_ai_analyzer()
    assert second is not first and second.enabled is False


def test_post_plan():
    from core.scheduler_manager import post_plan

    assert post_plan(["09:00", "15:00", "21:00"]) == [
        ("auto_0900", 9, 0, "currency"), ("auto_1500", 15, 0, "currency"), ("auto_2100", 21, 0, "crypto")]
    assert post_plan(["12:30"]) == [("auto_1230", 12, 30, "currency")]
    assert post_plan(["bad", "25:00", "08:05", "08:05"]) == [("auto_0805", 8, 5, "currency")]


async def test_channel_auto_posts_follow_settings(pg, api, monkeypatch):
    from datetime import datetime

    from core.scheduler_manager import TASHKENT, ChannelScheduler

    scheduler = ChannelScheduler()
    scheduler.init(bot=object(), channels=[])
    calls = []

    async def fake_run_slot(slot_id, kind, day, durable_only):
        calls.append((slot_id, kind, scheduler.channels()))
        return True

    monkeypatch.setattr(scheduler, "_run_slot", fake_run_slot)
    now = datetime(2026, 12, 15, 15, 20, tzinfo=TASHKENT)
    await _put(api, {"channel_id": "@banknews_test", "channel_post_times": ["09:00", "15:00", "21:00"]})
    assert await scheduler.run_due_posts(now=now) == ["auto_1500"]
    assert calls == [("auto_1500", "currency", ["@banknews_test"])]

    await _put(api, {"channel_auto_enabled": False})
    assert await scheduler.run_due_posts(now=now) == []


async def test_cors_origins_setting_allows_new_domain_without_restart(pg, api):
    origin = "https://banknews.uz"
    before = await api.options("/api/public-config", headers={"Origin": origin})
    assert "Access-Control-Allow-Origin" not in before.headers
    status, body = await _put(api, {"cors_origins": ["https://BankNews.uz/"]})
    assert status == 200
    items = _items(await (await api.get("/api/admin/settings", headers=ADMIN)).json())
    assert items["cors_origins"]["value"] == ["https://banknews.uz"]
    after = await api.options("/api/public-config", headers={"Origin": origin})
    assert after.headers["Access-Control-Allow-Origin"] == origin
    # env (CORS_ORIGINS) va standart originlar ham ishlashda davom etadi
    env_origin = await api.get("/health", headers={"Origin": "https://extra.example.com"})
    assert env_origin.headers["Access-Control-Allow-Origin"] == "https://extra.example.com"
    status, _ = await _put(api, {"cors_origins": ["banknews.uz/path"]})
    assert status == 400


async def test_cors_checklist_item(pg, api, fake_config, monkeypatch):
    monkeypatch.setattr(fake_config, "CORS_ORIGINS", [])
    body = await (await api.get("/api/admin/settings", headers=ADMIN)).json()
    assert {c["key"]: c for c in body["checklist"]}["cors_origins"]["ok"] is False
    await _put(api, {"cors_origins": ["https://banknews.uz"]})
    body = await (await api.get("/api/admin/settings", headers=ADMIN)).json()
    assert {c["key"]: c for c in body["checklist"]}["cors_origins"]["ok"] is True
