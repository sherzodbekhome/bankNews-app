"""
Admin kontent API (CONTRACT §3.2): bank mahsulotlari, kurslar, kanal postlari, broadcast tarixi,
ma'lumot manbasi holati va cron tick tozalashi — haqiqiy PostgreSQL bilan.
"""
import asyncio
from datetime import datetime, timedelta, timezone

import pytest

from tests.conftest import ADMIN_TG_ID, auth_header, session_token

ADMIN = auth_header(session_token(ADMIN_TG_ID, "Admin"))


class FakeBot:
    """Telegramga bormaydigan bot: yuborilgan xabarlarni yozib oladi."""

    def __init__(self, reject_html: bool = False, fail_chats=()):
        self.sent = []
        self.reject_html = reject_html
        self.fail_chats = set(fail_chats)

    async def _record(self, kind, chat_id, parse_mode, **payload):
        from aiogram.exceptions import TelegramBadRequest

        if chat_id in self.fail_chats:
            raise TelegramBadRequest(method=None, message="chat not found")
        if self.reject_html and parse_mode == "HTML":
            raise TelegramBadRequest(method=None, message="can't parse entities")
        self.sent.append({"kind": kind, "chat_id": chat_id, "parse_mode": parse_mode, **payload})

    async def send_message(self, chat_id, text, parse_mode="HTML", **kwargs):
        await self._record("message", chat_id, parse_mode, text=text)

    async def send_photo(self, chat_id, photo, caption=None, parse_mode="HTML", **kwargs):
        await self._record("photo", chat_id, parse_mode, photo=photo, caption=caption)


@pytest.fixture
async def bot_api(aiohttp_client, fake_config):
    from backend.api_server import create_app

    bot = FakeBot()
    client = await aiohttp_client(create_app(bot=bot))
    return client, bot


# ── Bank mahsulotlari ─────────────────────────────────────────────────────────

async def test_seed_runs_once_with_calculator_values(pg):
    from backend.bank_products import seed_if_empty

    assert await seed_if_empty() == 23
    assert await seed_if_empty() == 0
    anor = await pg.fetchrow("SELECT * FROM bank_products WHERE bank='Anorbank' AND kind='deposit'")
    assert float(anor["rate"]) == 25.5 and float(anor["min_amount"]) == 500000 and anor["max_amount"] is None
    assert anor["note"] == "Tekshirilmagan — admin yangilashi kerak" and anor["as_of"].isoformat() == "2026-12-15"
    xalq = await pg.fetchrow("SELECT * FROM bank_products WHERE bank='Xalq Banki' AND kind='credit'")
    assert float(xalq["rate"]) == 22 and float(xalq["max_amount"]) == 500000000


async def test_public_bank_products(pg, api):
    from backend.bank_products import seed_if_empty

    await seed_if_empty()
    body = await (await api.get("/api/bank-products?kind=deposit")).json()
    items = body["items"]
    assert body["ok"] is True and len(items) == 12 and {i["kind"] for i in items} == {"deposit"}
    assert items[0]["bank"] == "Anorbank" and items[0]["rate"] == 25.5          # eng yuqori stavka birinchi
    assert set(items[0]) == {"id", "bank", "kind", "rate", "min_amount", "max_amount", "term_months",
                             "currency", "note", "as_of", "updated_at"}
    assert items[0]["as_of"] == "2026-12-15" and items[0]["currency"] == "UZS"
    credits = (await (await api.get("/api/bank-products?kind=credit")).json())["items"]
    assert credits[0]["rate"] == 22                                              # eng arzon kredit birinchi
    assert len((await (await api.get("/api/bank-products")).json())["items"]) == 23
    assert (await api.get("/api/bank-products?kind=loan")).status == 400


async def test_bank_products_without_db_is_503(api):
    assert (await api.get("/api/bank-products")).status == 503


@pytest.mark.parametrize("body", [
    {"bank": "A", "kind": "deposit", "rate": 20},
    {"bank": "Bank", "kind": "loan", "rate": 20},
    {"bank": "Bank", "kind": "deposit", "rate": 101},
    {"bank": "Bank", "kind": "deposit", "rate": -1},
    {"bank": "Bank", "kind": "deposit", "rate": "abc"},
    {"bank": "Bank", "kind": "deposit", "rate": True},
    {"bank": "Bank", "kind": "deposit"},
    {"bank": "Bank", "kind": "deposit", "rate": 20, "min_amount": 10, "max_amount": 5},
    {"bank": "Bank", "kind": "deposit", "rate": 20, "term_months": 0},
    {"bank": "Bank", "kind": "deposit", "rate": 20, "as_of": "15.12.2026"},
    {"bank": "B" * 61, "kind": "credit", "rate": 20},
])
async def test_bank_product_validation(pg, api, body):
    response = await api.post("/api/admin/bank-products", json=body, headers=ADMIN)
    assert response.status == 400 and (await response.json())["ok"] is False


async def test_bank_product_crud_and_cache(pg, api):
    from backend.bank_products import seed_if_empty

    await seed_if_empty()
    before = (await (await api.get("/api/bank-products?kind=deposit")).json())["items"]   # keshga tushadi

    created = await api.post("/api/admin/bank-products", headers=ADMIN, json={
        "bank": "  Yangi Bank ", "kind": "deposit", "rate": "26.75", "min_amount": 1000000,
        "term_months": 13, "note": "Tekshirildi"})
    assert created.status == 200
    product_id = (await created.json())["id"]
    after = (await (await api.get("/api/bank-products?kind=deposit")).json())["items"]
    assert len(after) == len(before) + 1 and after[0]["bank"] == "Yangi Bank" and after[0]["rate"] == 26.75

    updated = await api.put(f"/api/admin/bank-products/{product_id}", headers=ADMIN, json={"rate": 19.5})
    assert updated.status == 200
    row = await pg.fetchrow("SELECT * FROM bank_products WHERE id=$1", product_id)
    assert float(row["rate"]) == 19.5 and row["bank"] == "Yangi Bank" and row["term_months"] == 13
    assert row["updated_by"] == "Admin"
    bad_update = await api.put(f"/api/admin/bank-products/{product_id}", headers=ADMIN,
                               json={"max_amount": 10})                     # min 1 000 000 > max 10
    assert bad_update.status == 400

    assert (await api.delete(f"/api/admin/bank-products/{product_id}", headers=ADMIN)).status == 200
    public_ids = [i["id"] for i in (await (await api.get("/api/bank-products")).json())["items"]]
    assert product_id not in public_ids
    admin_items = (await (await api.get("/api/admin/bank-products", headers=ADMIN)).json())["items"]
    mine = next(i for i in admin_items if i["id"] == product_id)
    assert mine["active"] is False and mine["updated_by"] == "Admin"

    assert (await api.put("/api/admin/bank-products/999999", headers=ADMIN, json={"rate": 1})).status == 404
    assert (await api.delete("/api/admin/bank-products/999999", headers=ADMIN)).status == 404
    assert (await api.delete("/api/admin/bank-products/abc", headers=ADMIN)).status == 400

    actions = [r["action"] for r in await pg.fetch("SELECT action FROM audit_log ORDER BY id")]
    assert actions == ["bank_product.create", "bank_product.update", "bank_product.delete"]


async def test_bank_products_admin_only(pg, api):
    user = auth_header(session_token(5))
    assert (await api.get("/api/admin/bank-products", headers=user)).status == 403
    assert (await api.post("/api/admin/bank-products", json={}, headers=user)).status == 403


async def test_admin_rates(pg, api):
    assert (await api.post("/api/admin/rate", headers=ADMIN,
                           json={"currency": "usd", "buy": 12100, "sell": 12200})).status == 200
    body = await (await api.get("/api/admin/rates", headers=ADMIN)).json()
    assert body["items"][0]["currency"] == "USD" and body["items"][0]["buy"] == 12100
    assert body["items"][0]["updated_at"]
    assert (await pg.fetchval("SELECT action FROM audit_log")) == "rate.set"


# ── Kanal ─────────────────────────────────────────────────────────────────────

async def test_channel_post_lifecycle(pg, api):
    send_at = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
    created = await api.post("/api/admin/channel/posts", headers=ADMIN,
                             json={"text": "Ertaga kurslar", "send_at": send_at})
    assert created.status == 200
    body = await created.json()
    assert body["status"] == "pending"
    channel = await (await api.get("/api/admin/channel", headers=ADMIN)).json()
    assert channel["auto"] == {"enabled": True, "times": ["09:00", "15:00", "21:00"]}
    assert channel["scheduled"][0]["id"] == body["id"] and channel["scheduled"][0]["created_by"] == "Admin"
    assert set(channel["scheduled"][0]) == {"id", "text", "photo_url", "send_at", "status", "sent_at",
                                            "error", "created_by"}
    assert channel["recent_slots"] == []

    assert (await api.delete(f"/api/admin/channel/posts/{body['id']}", headers=ADMIN)).status == 200
    assert await pg.fetchval("SELECT status FROM scheduled_posts WHERE id=$1", body["id"]) == "cancelled"
    assert (await api.delete(f"/api/admin/channel/posts/{body['id']}", headers=ADMIN)).status == 400
    assert (await api.delete("/api/admin/channel/posts/424242", headers=ADMIN)).status == 404


@pytest.mark.parametrize("body", [
    {"text": ""},
    {"text": "x" * 4097},
    {"text": "x" * 1100, "photo_url": "https://example.com/a.jpg"},
    {"text": "ok", "photo_url": "http://insecure.example.com/a.jpg"},
    {"text": "ok", "send_at": "2020-01-01T09:00:00+05:00"},
    {"text": "ok", "send_at": "ertaga"},
])
async def test_channel_post_validation(pg, api, body):
    response = await api.post("/api/admin/channel/posts", headers=ADMIN, json=body)
    assert response.status == 400


async def test_send_now_delivers_to_configured_channel(pg, bot_api):
    client, bot = bot_api
    await client.put("/api/admin/settings", headers=ADMIN, json={"values": {"channel_id": "@banknews_test"}})
    response = await client.post("/api/admin/channel/posts", headers=ADMIN,
                                 json={"text": "<b>Diqqat</b>", "send_at": None})
    body = await response.json()
    assert body["status"] == "sent"
    assert bot.sent == [{"kind": "message", "chat_id": "@banknews_test", "parse_mode": "HTML",
                         "text": "<b>Diqqat</b>"}]
    row = await pg.fetchrow("SELECT * FROM scheduled_posts WHERE id=$1", body["id"])
    assert row["sent_at"] is not None and row["error"] is None


async def test_deliver_due_posts(pg):
    from backend.channel_posts import deliver_due_posts

    await pg.execute(
        """INSERT INTO scheduled_posts(text, photo_url, send_at, status, created_by) VALUES
           ('due <b', NULL, NOW() - interval '1 minute', 'pending', 'a'),
           ('photo', 'https://example.com/p.jpg', NOW() - interval '2 minute', 'pending', 'a'),
           ('later', NULL, NOW() + interval '1 hour', 'pending', 'a')"""
    )
    bot = FakeBot(reject_html=True)
    assert await deliver_due_posts(bot, ["@chan"]) == 2
    assert [s["parse_mode"] for s in bot.sent] == [None, None]          # HTML xatosi → oddiy matn
    statuses = dict(await pg.fetch("SELECT text, status FROM scheduled_posts"))
    assert statuses == {"due <b": "sent", "photo": "sent", "later": "pending"}

    await pg.execute("INSERT INTO scheduled_posts(text, send_at, status) VALUES('x', NOW(), 'pending')")
    assert await deliver_due_posts(FakeBot(), []) == 0
    failed = await pg.fetchrow("SELECT status, error FROM scheduled_posts WHERE text='x'")
    assert failed["status"] == "failed" and "channel_id" in failed["error"]
    assert await deliver_due_posts(None, ["@chan"]) == 0


# ── Broadcast tarixi ──────────────────────────────────────────────────────────

async def _wait_broadcasts():
    from backend import admin_handler

    if admin_handler._tasks:
        await asyncio.gather(*list(admin_handler._tasks))


async def test_broadcast_is_persisted(pg, bot_api, monkeypatch):
    from backend import admin_handler

    monkeypatch.setattr(admin_handler, "SEND_INTERVAL", 0)
    client, bot = bot_api
    await pg.execute(
        """INSERT INTO users(user_id, first_name, language_code, blocked) VALUES
           (1,'a','uz',FALSE),(2,'b','ru',FALSE),(3,'c','uz',TRUE)"""
    )
    audience = await (await client.get("/api/admin/broadcast-audience?lang=all", headers=ADMIN)).json()
    assert audience == {"ok": True, "count": 2}
    assert (await (await client.get("/api/admin/broadcast-audience?lang=uz", headers=ADMIN)).json())["count"] == 1
    assert (await client.get("/api/admin/broadcast-audience?lang=xx", headers=ADMIN)).status == 400

    response = await client.post("/api/admin/broadcast", headers=ADMIN, json={"text": "Salom", "lang": "all"})
    assert response.status == 202
    job = await response.json()
    await _wait_broadcasts()
    assert sorted(s["chat_id"] for s in bot.sent) == [1, 2]                     # bloklangan (3) o'tkazildi

    history = await (await client.get("/api/admin/broadcasts", headers=ADMIN)).json()
    item = history["items"][0]
    assert item["id"] == job["job_id"] and item["status"] == "done" and item["sent"] == 2
    assert item["created_by"] == "Admin" and item["text"] == "Salom" and item["has_media"] is False
    assert item["finished_at"] is not None

    live = await client.get(f"/api/admin/broadcast/{job['job_id']}", headers=ADMIN)
    assert live.status == 200 and (await live.json())["status"] == "done"      # oldin 500 edi
    admin_handler._jobs.clear()                                                  # "server qayta ishga tushdi"
    status = await (await client.get(f"/api/admin/broadcast/{job['job_id']}", headers=ADMIN)).json()
    assert status["status"] == "done" and status["sent"] == 2 and isinstance(status["started_at"], int)
    assert (await pg.fetchval("SELECT action FROM audit_log")) == "broadcast.create"


async def test_interrupted_broadcasts_are_marked(pg):
    from backend.admin_handler import mark_interrupted_broadcasts

    await pg.execute("INSERT INTO broadcasts(id, status, total) VALUES('j1','running',5),('j2','done',5)")
    await mark_interrupted_broadcasts()
    assert dict(await pg.fetch("SELECT id, status FROM broadcasts")) == {"j1": "interrupted", "j2": "done"}


# ── Ma'lumot manbasi ──────────────────────────────────────────────────────────

SAMPLE_DATA = {"ok": True, "updated": "2026-12-15T04:00:00Z", "source": "bank.uz",
               "data": {"USD": [{"name": "A"}] * 28, "EUR": [{"name": "A"}] * 26},
               "cbu": {"USD": 12023.61}, "metals": {"XAU": {"usd": 3870.1}}, "metals_updated": "2026-12-15T04:00:00Z"}


def test_summarize_banks_data():
    from backend.data_health import summarize_banks_data

    fresh = summarize_banks_data(SAMPLE_DATA, now=datetime(2026, 12, 15, 6, 0, tzinfo=timezone.utc))
    assert fresh["age_minutes"] == 120 and fresh["stale"] is False
    assert fresh["currencies"] == {"USD": {"banks": 28}, "EUR": {"banks": 26}}
    assert fresh["cbu"] == {"USD": 12023.61} and fresh["metals"] == {"XAU": {"usd": 3870.1}}
    old = summarize_banks_data(SAMPLE_DATA, now=datetime(2026, 12, 15, 17, 1, tzinfo=timezone.utc))
    assert old["stale"] is True
    empty = summarize_banks_data(None)
    assert empty["stale"] is True and empty["metals"] is None and empty["currencies"] == {}


async def test_data_health_degrades_when_github_offline(pg, api, monkeypatch):
    from backend import data_health
    from backend.api_handlers import BanksDataFile

    async def remote():
        return SAMPLE_DATA

    async def offline():
        raise OSError("tarmoq yo'q")

    monkeypatch.setattr(BanksDataFile, "_fetch_remote", staticmethod(remote))
    monkeypatch.setattr(data_health, "fetch_workflow_runs", offline)
    body = await (await api.get("/api/admin/data-health", headers=ADMIN)).json()
    assert body["ok"] is True and body["workflow"] is None and body["can_trigger"] is False
    assert body["banks_data"]["currencies"]["USD"] == {"banks": 28}


async def test_data_health_lists_workflow_runs(pg, api, monkeypatch):
    from backend import data_health

    calls = []

    async def runs():
        calls.append(1)
        return {"runs": [{"id": 1, "status": "completed", "conclusion": "success",
                          "created_at": "2026-12-15T04:00:00Z", "html_url": "https://github.com/x"}]}

    monkeypatch.setattr(data_health, "fetch_workflow_runs", runs)
    first = await (await api.get("/api/admin/data-health", headers=ADMIN)).json()
    await api.get("/api/admin/data-health", headers=ADMIN)
    assert first["workflow"]["runs"][0]["conclusion"] == "success" and len(calls) == 1   # 5 daqiqa kesh


async def test_data_refresh(pg, api, monkeypatch):
    from backend import data_health

    no_token = await api.post("/api/admin/data-refresh", headers=ADMIN)
    assert no_token.status == 400 and (await no_token.json())["code"] == "no_token"

    await api.put("/api/admin/settings", headers=ADMIN, json={"values": {"github_token": "ghp_test_token_123456"}})
    used = []

    async def fake_dispatch(token):
        used.append(token)
        return 204

    monkeypatch.setattr(data_health, "dispatch_workflow", fake_dispatch)
    ok = await api.post("/api/admin/data-refresh", headers=ADMIN)
    assert ok.status == 200 and used == ["ghp_test_token_123456"]
    assert (await api.post("/api/admin/data-refresh", headers=ADMIN)).status == 429
    health = await (await api.get("/api/admin/data-health", headers=ADMIN)).json()
    assert health["can_trigger"] is True

    async def rejected(token):
        return 403

    data_health._last_refresh["at"] = 0.0
    monkeypatch.setattr(data_health, "dispatch_workflow", rejected)
    response = await api.post("/api/admin/data-refresh", headers=ADMIN)
    assert response.status == 502 and (await response.json())["code"] == "github_rejected"


# ── Cron tick ─────────────────────────────────────────────────────────────────

async def test_cron_tick_cleans_old_analytics(pg, api, fake_config, monkeypatch):
    from backend import cron_handler
    from backend.analytics import tashkent_today

    monkeypatch.setattr(fake_config, "CRON_SECRET", "s3cret")
    today = tashkent_today()
    await pg.execute(
        "INSERT INTO analytics_daily(day, platform, visitor_id, hits) VALUES($1,'web','old-visitor',1),"
        "($2,'web','new-visitor',1)",
        today - timedelta(days=401), today - timedelta(days=10),
    )
    response = await api.post("/api/cron/tick", headers={"X-Cron-Secret": "s3cret"})
    assert response.status == 200
    await asyncio.gather(*list(cron_handler._background))
    assert [r["visitor_id"] for r in await pg.fetch("SELECT visitor_id FROM analytics_daily")] == ["new-visitor"]


async def test_cors_allows_put(api):
    response = await api.options("/api/admin/settings", headers={
        "Origin": "http://localhost:3300", "Access-Control-Request-Method": "PUT"})
    assert response.status == 204 and "PUT" in response.headers["Access-Control-Allow-Methods"]


async def test_uzbek_and_cyrillic_text_roundtrip(pg, api):
    """Test bazasi UTF8 (production kabi): ʻ, ʼ va kirill 503 bermasligi kerak."""
    created = await api.post("/api/admin/bank-products", headers=ADMIN, json={
        "bank": "Oʻzsanoatqurilishbank", "kind": "credit", "rate": 24, "note": "Проверено — taʼlim krediti"})
    assert created.status == 200
    item = (await (await api.get("/api/bank-products?kind=credit")).json())["items"][0]
    assert item["bank"] == "Oʻzsanoatqurilishbank" and item["note"] == "Проверено — taʼlim krediti"


async def test_workflow_runs_fall_back_to_anonymous_when_token_rejected(pg, api, monkeypatch):
    from backend import data_health

    await api.put("/api/admin/settings", headers=ADMIN, json={"values": {"github_token": "ghp_expired_token_999"}})
    calls = []

    async def fake_get_runs(with_token):
        calls.append(with_token)
        if with_token:
            return 401, None
        return 200, {"workflow_runs": [{"id": 7, "status": "completed", "conclusion": "success",
                                        "created_at": "2026-12-15T04:00:00Z", "html_url": "https://x", "extra": 1}]}

    monkeypatch.setattr(data_health, "_get_runs", fake_get_runs)
    result = await data_health.fetch_workflow_runs()
    assert calls == [True, False]
    assert result == {"runs": [{"id": 7, "status": "completed", "conclusion": "success",
                                "created_at": "2026-12-15T04:00:00Z", "html_url": "https://x"}]}


async def test_broadcast_with_rejected_html_falls_back_to_plain_text(pg, aiohttp_client, fake_config, monkeypatch):
    """Bot standarti HTML: "kurs < 13 000" kabi matn hamma uchun yiqilmasin — oddiy matn bilan ketadi."""
    from backend import admin_handler
    from backend.api_server import create_app

    monkeypatch.setattr(admin_handler, "SEND_INTERVAL", 0)
    bot = FakeBot(reject_html=True)
    client = await aiohttp_client(create_app(bot=bot))
    await pg.execute("INSERT INTO users(user_id, first_name) VALUES (1,'a'),(2,'b'),(3,'c')")
    response = await client.post("/api/admin/broadcast", headers=ADMIN,
                                 json={"text": "USD kursi < 13 000", "lang": "all"})
    assert response.status == 202
    await _wait_broadcasts()
    assert sorted(s["chat_id"] for s in bot.sent) == [1, 2, 3]
    assert {s["parse_mode"] for s in bot.sent} == {None}
    item = (await (await client.get("/api/admin/broadcasts", headers=ADMIN)).json())["items"][0]
    assert item["sent"] == 3 and item["failed"] == 0


async def test_broadcast_html_is_kept_when_valid(pg, bot_api, monkeypatch):
    from backend import admin_handler

    monkeypatch.setattr(admin_handler, "SEND_INTERVAL", 0)
    client, bot = bot_api
    await pg.execute("INSERT INTO users(user_id, first_name) VALUES (1,'a')")
    await client.post("/api/admin/broadcast", headers=ADMIN, json={"text": "<b>Yangi</b>", "lang": "all"})
    await _wait_broadcasts()
    assert bot.sent == [{"kind": "message", "chat_id": 1, "parse_mode": "HTML", "text": "<b>Yangi</b>"}]


@pytest.mark.parametrize("text", ["x" * 4097, "😀" * 2049])
async def test_broadcast_text_limit_counts_utf16(pg, bot_api, text):
    client, bot = bot_api
    await pg.execute("INSERT INTO users(user_id, first_name) VALUES (1,'a')")
    response = await client.post("/api/admin/broadcast", headers=ADMIN, json={"text": text, "lang": "all"})
    assert response.status == 400
    assert bot.sent == [] and await pg.fetchval("SELECT COUNT(*) FROM broadcasts") == 0


async def test_channel_post_limit_counts_utf16(pg, api):
    # 2049 emoji = 4098 UTF-16 birlik — Telegram rad etadi, server ham oldindan rad etishi kerak
    response = await api.post("/api/admin/channel/posts", headers=ADMIN, json={"text": "😀" * 2049})
    assert response.status == 400
    ok = await api.post("/api/admin/channel/posts", headers=ADMIN, json={"text": "😀" * 2048})
    assert ok.status == 200


async def test_unicode_digit_ids_are_400_not_500(pg, api):
    # "²" isdigit() dan o'tadi, lekin int() uni o'qiy olmaydi — oldin 500 qaytardi
    assert (await api.put("/api/admin/bank-products/%C2%B2", headers=ADMIN, json={"rate": 1})).status == 400
    assert (await api.delete("/api/admin/bank-products/%C2%B2", headers=ADMIN)).status == 400
    assert (await api.delete("/api/admin/channel/posts/%C2%B2", headers=ADMIN)).status == 400
    created = await api.post("/api/admin/bank-products", headers=ADMIN,
                             json={"bank": "Anorbank", "kind": "deposit", "rate": 20, "term_months": "²"})
    assert created.status == 400
