"""
Platformalar statistikasi va foydalanuvchilar (CONTRACT §1, §3.2) — haqiqiy PostgreSQL bilan.
Test bazasi bo'lmasa `pg` fiksturasi testlarni skip qiladi.
"""
import json
from datetime import datetime, timedelta, timezone

import pytest

from tests.conftest import ADMIN_TG_ID, auth_header, session_token

ADMIN = auth_header(session_token(ADMIN_TG_ID, "Admin"))
VISITOR = "9b2f0c3e-1111-4a5b-8c9d-000000000001"


async def _count(db, sql, *args):
    return await db.fetchval(sql, *args)


# ── POST /api/track ───────────────────────────────────────────────────────────

async def test_track_validates_and_dedupes(pg, api):
    bad = await api.post("/api/track", json={"visitor_id": "short", "platform": "web"})
    assert bad.status == 400 and (await bad.json())["ok"] is False
    bad_platform = await api.post("/api/track", json={"visitor_id": VISITOR, "platform": "tg_bot"})
    assert bad_platform.status == 400

    body = {"visitor_id": VISITOR, "platform": "web", "path": "/uz/" + "x" * 300, "lang": "uz",
            "device": "desktop", "user_uid": "forged-uid"}
    assert (await api.post("/api/track", json=body)).status == 204
    assert (await api.post("/api/track", json=body)).status == 204   # 30 s ichida — tashlanadi
    row = await pg.fetchrow("SELECT * FROM analytics_visitors WHERE visitor_id=$1", VISITOR)
    assert row["hits"] == 1 and row["platform"] == "web"
    assert len(row["last_path"]) == 200
    assert row["user_uid"] is None                                    # klient uid siga ishonilmaydi
    assert await _count(pg, "SELECT hits FROM analytics_daily WHERE visitor_id=$1", VISITOR) == 1

    # Boshqa platforma — alohida yozuv; Bearer token bo'lsa uid tokendan olinadi
    mini = {"visitor_id": VISITOR, "platform": "tg_miniapp"}
    response = await api.post("/api/track", json=mini, headers=auth_header(session_token(555)))
    assert response.status == 204
    assert await _count(pg, "SELECT user_uid FROM analytics_visitors WHERE platform='tg_miniapp'") == "tg:555"


async def test_track_dedupe_window_expires(pg, api, monkeypatch):
    from backend import analytics

    clock = {"now": 1000.0}
    monkeypatch.setattr(analytics.time, "monotonic", lambda: clock["now"])
    body = {"visitor_id": VISITOR, "platform": "mobile"}
    await api.post("/api/track", json=body)
    clock["now"] += 31
    await api.post("/api/track", json=body)
    assert await _count(pg, "SELECT hits FROM analytics_visitors WHERE visitor_id=$1", VISITOR) == 2


async def test_track_limits_writes_per_ip(pg, api, monkeypatch):
    """Har so'rovda yangi visitor_id — dedupe chetlab o'tiladi; IP chegarasi DB yozuvlarini to'xtatadi."""
    from backend import analytics

    monkeypatch.setattr(analytics, "IP_LIMIT_PER_WINDOW", 3)
    spoofed = {"X-Forwarded-For": "1.1.1.1, 9.9.9.9"}
    for i in range(5):
        body = {"visitor_id": f"flood-visitor-{i:04d}", "platform": "web"}
        assert (await api.post("/api/track", json=body, headers=spoofed)).status == 204
    assert await _count(pg, "SELECT COUNT(*) FROM analytics_visitors") == 3
    # Klient qo'shgan birinchi qiymatni almashtirish limitni chetlab o'tmaydi (oxirgisi — proksi qo'shgani)
    other_client = {"X-Forwarded-For": "2.2.2.2, 9.9.9.9"}
    await api.post("/api/track", json={"visitor_id": "flood-visitor-x", "platform": "web"}, headers=other_client)
    assert await _count(pg, "SELECT COUNT(*) FROM analytics_visitors") == 3
    # Boshqa haqiqiy manzil — o'z chegarasi
    real_other = {"X-Forwarded-For": "8.8.8.8"}
    await api.post("/api/track", json={"visitor_id": "other-visitor-1", "platform": "web"}, headers=real_other)
    assert await _count(pg, "SELECT COUNT(*) FROM analytics_visitors") == 4


async def test_track_without_db_is_still_204(api):
    response = await api.post("/api/track", json={"visitor_id": VISITOR, "platform": "web"})
    assert response.status == 204


# ── Overview ──────────────────────────────────────────────────────────────────

async def _seed_visit(db, visitor, platform, days_ago, last_seen_min=60, user_uid=None):
    from backend.analytics import tashkent_today

    day = tashkent_today() - timedelta(days=days_ago)
    seen = datetime.now(timezone.utc) - timedelta(minutes=last_seen_min)
    await db.execute(
        """INSERT INTO analytics_visitors(visitor_id, platform, user_uid, first_seen, last_seen, hits)
           VALUES($1,$2,$3,$4,$4,1)
           ON CONFLICT (visitor_id, platform) DO UPDATE SET last_seen=GREATEST(analytics_visitors.last_seen, $4)""",
        visitor, platform, user_uid, seen,
    )
    await db.execute(
        "INSERT INTO analytics_daily(day, platform, visitor_id, user_uid, hits) VALUES($1,$2,$3,$4,1) "
        "ON CONFLICT DO NOTHING",
        day, platform, visitor, user_uid,
    )


async def test_overview_counts_per_platform_and_window(pg, api):
    await _seed_visit(pg, "web-visitor-a", "web", 0, last_seen_min=1)       # online + bugun
    await _seed_visit(pg, "web-visitor-b", "web", 3)                         # hafta
    await _seed_visit(pg, "web-visitor-c", "web", 10)                        # oy
    await _seed_visit(pg, "web-visitor-d", "web", 45)                        # faqat jami
    await _seed_visit(pg, "tg:777", "tg_bot", 0, last_seen_min=2, user_uid="tg:777")
    await _seed_visit(pg, "mini-visitor-1", "tg_miniapp", 6)
    await pg.execute("INSERT INTO users(user_id, first_name) VALUES(777, 'Bot user')")
    await pg.execute("INSERT INTO web_users(uid, email, provider, blocked) VALUES('g1','a@b.uz','google.com',TRUE)")

    response = await api.get("/api/admin/overview", headers=ADMIN)
    assert response.status == 200
    body = await response.json()
    assert body["ok"] is True and body["online_window_min"] == 5
    assert set(body["platforms"]) == {"web", "tg_miniapp", "mobile", "tg_bot"}
    assert body["platforms"]["web"] == {"online": 1, "today": 1, "week": 2, "month": 3, "total": 4}
    assert body["platforms"]["tg_bot"] == {"online": 1, "today": 1, "week": 1, "month": 1, "total": 1}
    assert body["platforms"]["tg_miniapp"] == {"online": 0, "today": 0, "week": 1, "month": 1, "total": 1}
    assert body["platforms"]["mobile"] == {"online": 0, "today": 0, "week": 0, "month": 0, "total": 0}
    totals = body["totals"]
    assert totals["online"] == 2 and totals["today"] == 2
    assert totals["registered_users"] == 1 and totals["bot_users"] == 1 and totals["blocked"] == 1
    daily = body["daily"]
    assert len(daily) == 30
    assert daily[0]["day"] < daily[-1]["day"]                                # eskidan yangiga
    assert daily[-1] == {"day": daily[-1]["day"], "web": 1, "tg_miniapp": 0, "mobile": 0, "tg_bot": 1}
    assert sum(d["web"] for d in daily) == 3


async def test_overview_requires_admin(pg, api):
    assert (await api.get("/api/admin/overview")).status == 401
    forbidden = await api.get("/api/admin/overview", headers=auth_header(session_token(7)))
    assert forbidden.status == 403


async def test_overview_without_db_is_503(api):
    assert (await api.get("/api/admin/overview", headers=ADMIN)).status == 503


async def test_online_list_joins_user(pg, api):
    await _seed_visit(pg, "tg:900", "tg_miniapp", 0, last_seen_min=1, user_uid="tg:900")
    await _seed_visit(pg, "anon-visitor-1", "web", 0, last_seen_min=3)
    await _seed_visit(pg, "old-visitor-1", "web", 0, last_seen_min=30)
    await pg.execute("INSERT INTO web_users(uid, name, provider, telegram_id, username) "
                     "VALUES('tg:900','Ali','telegram',900,'ali')")
    body = await (await api.get("/api/admin/online", headers=ADMIN)).json()
    assert [i["visitor_id"] for i in body["items"]] == ["tg:900", "anon-visitor-1"]
    assert body["items"][0]["user"] == {"uid": "tg:900", "name": "Ali", "email": None, "username": "ali"}
    assert body["items"][1]["user"] is None


# ── Foydalanuvchilar ──────────────────────────────────────────────────────────

async def _seed_people(db):
    await db.execute(
        """INSERT INTO web_users(uid, email, name, provider, telegram_id, username, last_seen) VALUES
           ('google-1', 'vali@example.com', 'Vali', 'google.com', NULL, NULL, NOW() - interval '1 hour'),
           ('pass-1', 'gul@example.com', 'Gulnora', 'password', NULL, NULL, NOW() - interval '2 hour'),
           ('tg:100', NULL, 'Tg Ali', 'telegram', 100, 'tgali', NOW() - interval '3 hour')"""
    )
    await db.execute(
        """INSERT INTO users(user_id, username, first_name, language_code, last_active) VALUES
           (100, 'tgali', 'Ali', 'uz', NOW() - interval '10 minute'),
           (200, 'botonly', 'Bot Only', 'ru', NOW() - interval '5 hour')"""
    )
    await _seed_visit(db, "web-dev-google1", "web", 0, user_uid="google-1")
    await _seed_visit(db, "tg:100", "tg_miniapp", 0, user_uid="tg:100")


async def test_users_merge_web_and_bot(pg, api):
    await _seed_people(pg)
    body = await (await api.get("/api/admin/users", headers=ADMIN)).json()
    assert body["ok"] is True and body["total"] == 4
    by_uid = {u["uid"]: u for u in body["items"]}
    assert set(by_uid) == {"google-1", "pass-1", "tg:100", "tg:200"}
    assert by_uid["tg:100"]["platforms"] == ["tg_miniapp", "tg_bot"]       # bitta odam, ikki platforma
    assert by_uid["tg:100"]["telegram_id"] == 100 and by_uid["tg:100"]["name"] == "Tg Ali"
    assert by_uid["tg:200"]["provider"] == "telegram" and by_uid["tg:200"]["platforms"] == ["tg_bot"]
    assert by_uid["google-1"]["platforms"] == ["web"]
    assert by_uid["pass-1"]["platforms"] == []
    assert body["items"][0]["uid"] == "tg:100"                               # last_seen kamayish tartibida

    async def uids(query):
        data = await (await api.get(f"/api/admin/users?{query}", headers=ADMIN)).json()
        return sorted(u["uid"] for u in data["items"]), data["total"]

    assert await uids("q=gul") == (["pass-1"], 1)
    assert await uids("q=200") == (["tg:200"], 1)
    assert await uids("q=50%25") == ([], 0)                                 # % harfiy qidiriladi
    assert await uids("platform=tg_bot") == (["tg:100", "tg:200"], 2)
    assert await uids("platform=web") == (["google-1"], 1)
    paged = await (await api.get("/api/admin/users?page=2&page_size=3", headers=ADMIN)).json()
    assert paged["total"] == 4 and len(paged["items"]) == 1 and paged["page"] == 2


async def test_user_detail(pg, api):
    await _seed_people(pg)
    await pg.execute("INSERT INTO web_alerts(uid, currency, direction, threshold) VALUES('tg:100','USD','above',13000)")
    await pg.execute("""INSERT INTO web_portfolios(uid, portfolio) VALUES('tg:100', $1)""",
                     json.dumps([{"c": "USD"}, {"c": "EUR"}]))
    body = await (await api.get("/api/admin/user?uid=tg:100", headers=ADMIN)).json()
    user = body["user"]
    assert user["uid"] == "tg:100" and user["portfolio_items"] == 2
    assert user["alerts"][0]["currency"] == "USD" and user["alerts"][0]["threshold"] == 13000.0
    assert user["recent"][0]["platform"] == "tg_miniapp" and user["recent"][0]["hits"] == 1
    assert (await api.get("/api/admin/user?uid=nobody", headers=ADMIN)).status == 404


async def test_block_enforcement_everywhere(pg, api):
    from core.database import db

    await _seed_people(pg)
    token = session_token(100, "Ali")
    assert (await api.get("/api/user/me", headers=auth_header(token))).status == 200

    response = await api.post("/api/admin/user/block", headers=ADMIN,
                              json={"uid": "tg:100", "blocked": True, "reason": "spam"})
    assert response.status == 200 and (await response.json()) == {"ok": True}

    blocked = await api.get("/api/user/me", headers=auth_header(token))
    assert blocked.status == 403
    assert await blocked.json() == {"ok": False, "error": "Hisobingiz bloklangan", "code": "blocked"}
    assert 100 not in await db.get_broadcast_user_ids("all")
    assert await db.count_broadcast_users("all") == 1
    listed = await (await api.get("/api/admin/users?status=blocked", headers=ADMIN)).json()
    assert [u["uid"] for u in listed["items"]] == ["tg:100"]
    detail = await (await api.get("/api/admin/user?uid=tg:100", headers=ADMIN)).json()
    assert detail["user"]["blocked"] is True and detail["user"]["blocked_reason"] == "spam"

    audit_rows = await pg.fetch("SELECT action, target, actor_uid FROM audit_log")
    assert [(r["action"], r["target"], r["actor_uid"]) for r in audit_rows] == [
        ("user.block", "tg:100", f"tg:{ADMIN_TG_ID}")]

    await api.post("/api/admin/user/block", headers=ADMIN, json={"uid": "tg:100", "blocked": False})
    assert (await api.get("/api/user/me", headers=auth_header(token))).status == 200
    assert 100 in await db.get_broadcast_user_ids("all")


async def test_block_rules(pg, api):
    await _seed_people(pg)
    self_block = await api.post("/api/admin/user/block", headers=ADMIN,
                                json={"uid": f"tg:{ADMIN_TG_ID}", "blocked": True})
    assert self_block.status == 400
    missing = await api.post("/api/admin/user/block", headers=ADMIN, json={"uid": "ghost", "blocked": True})
    assert missing.status == 404
    invalid = await api.post("/api/admin/user/block", headers=ADMIN, json={"uid": "tg:100", "blocked": "yes"})
    assert invalid.status == 400
    # Firebase-admin (env ADMIN_UIDS) ni boshqa admin bloklay olmaydi
    await pg.execute("INSERT INTO web_users(uid, provider) VALUES('firebase-admin-uid','google.com')")
    admin_target = await api.post("/api/admin/user/block", headers=ADMIN,
                                  json={"uid": "firebase-admin-uid", "blocked": True})
    assert admin_target.status == 400


async def test_blocked_settings_admin_is_refused(pg, api):
    """Bloklangan odam keyin admin_telegram_ids ga qo'shilsa ham admin API 403 blocked qaytaradi."""
    from core.settings import settings

    await pg.execute("INSERT INTO users(user_id, first_name, blocked) VALUES(555, 'Vali', TRUE)")
    await settings.save({"admin_telegram_ids": "555"}, "test")
    token = auth_header(session_token(555, "Vali"))
    response = await api.get("/api/admin/overview", headers=token)
    assert response.status == 403 and (await response.json())["code"] == "blocked"

    await pg.execute("UPDATE users SET blocked=FALSE WHERE user_id=555")
    from backend import user_blocks
    user_blocks.clear_cache()
    assert (await api.get("/api/admin/overview", headers=token)).status == 200

    # Env admin (ADMIN_ID) bloklangan bo'lsa ham kira oladi — qulflanib qolishdan himoya
    await pg.execute(f"INSERT INTO users(user_id, first_name, blocked) VALUES({ADMIN_TG_ID}, 'Boss', TRUE)")
    assert (await api.get("/api/admin/overview", headers=ADMIN)).status == 200


async def test_blocked_user_cannot_log_in_with_telegram(pg, api):
    from tests.conftest import FAKE_BOT_TOKEN
    from tests.test_telegram_auth import build_init_data
    import time

    await pg.execute("INSERT INTO users(user_id, first_name, blocked) VALUES(777000, 'Ali', TRUE)")
    init_data = build_init_data(FAKE_BOT_TOKEN, int(time.time()))
    response = await api.post("/api/auth/telegram", json={"initData": init_data})
    assert response.status == 403 and (await response.json())["code"] == "blocked"


# ── Bot (tg_bot) ──────────────────────────────────────────────────────────────

@pytest.fixture
def live_bot(fake_config, monkeypatch):
    from aiogram import Bot

    from backend.api_handlers import BankUzHandler
    from telegram_bot.bot import build_dispatcher
    from tests.conftest import FAKE_BOT_TOKEN
    from tests.test_bot_dispatch import SAMPLE, RecordingSession

    async def fake_parsed():
        return SAMPLE

    monkeypatch.setattr(BankUzHandler, "get_parsed", staticmethod(fake_parsed))
    session = RecordingSession()
    bot = Bot(token=FAKE_BOT_TOKEN, session=session)
    return bot, build_dispatcher(bot), session


async def test_bot_middleware_records_tg_bot_and_ignores_blocked(pg, live_bot):
    from aiogram.methods import SendMessage

    from backend import user_blocks
    from tests.test_bot_dispatch import _message_update

    bot, dp, session = live_bot
    await dp.feed_update(bot, _message_update("/start", user_id=5))
    row = await pg.fetchrow("SELECT * FROM analytics_visitors WHERE visitor_id='tg:5'")
    assert row["platform"] == "tg_bot" and row["user_uid"] == "tg:5" and row["last_path"] == "/start"
    assert row["lang"] == "ru"
    assert await pg.fetchval("SELECT COUNT(*) FROM users WHERE user_id=5") == 1
    replies = len([c for c in session.calls if isinstance(c, SendMessage)])
    assert replies == 1

    await user_blocks.set_blocked("tg:5", True, "spam")
    await dp.feed_update(bot, _message_update("/help", user_id=5))
    assert len([c for c in session.calls if isinstance(c, SendMessage)]) == replies   # javob yo'q
