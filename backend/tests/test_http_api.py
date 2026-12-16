"""HTTP qatlami: JSON serializatsiya, CORS, auth endpointlari va cron tick (aiohttp test client)."""
import json
import time
from datetime import date, datetime, timezone
from decimal import Decimal

import pytest

from backend import http_utils
from backend.auth_handler import Principal, compute_is_admin, parse_alert
from tests.conftest import FAKE_BOT_TOKEN
from tests.test_telegram_auth import build_init_data

GH_ORIGIN = "https://sherzodbekhome.github.io"


# ── JSON ──────────────────────────────────────────────────────────────────────

def test_dumps_handles_datetime_and_decimal():
    payload = {
        "created_at": datetime(2026, 11, 17, 9, 35, tzinfo=timezone.utc),
        "day": date(2026, 11, 17),
        "threshold": Decimal("12500.50"),
    }
    decoded = json.loads(http_utils.dumps(payload))
    assert decoded == {"created_at": "2026-11-17T09:35:00+00:00", "day": "2026-11-17", "threshold": 12500.5}


def test_error_response_shape():
    response = http_utils.error("Xato", 418)
    assert response.status == 418
    assert json.loads(response.text) == {"ok": False, "error": "Xato"}


@pytest.mark.parametrize("origin, allowed", [
    (GH_ORIGIN, True),
    ("http://localhost:5173", True),
    ("http://127.0.0.1:3000", True),
    ("http://localhost", True),
    ("https://extra.example.com", True),
    ("https://evil.example.com", False),
    ("http://localhost.evil.com", False),
    ("https://sherzodbekhome.github.io.evil.com", False),
    ("", False),
])
def test_is_allowed_origin(origin, allowed):
    assert http_utils.is_allowed_origin(origin, ["https://extra.example.com"]) is allowed


# ── Admin qoidalari va validatsiya ────────────────────────────────────────────

def test_admin_rules():
    rules = dict(admin_id=42, admin_uids={"uid-1"}, admin_emails={"boss@example.com"})
    tg_admin = Principal(uid="tg:42", provider="telegram", telegram_id=42)
    tg_user = Principal(uid="tg:7", provider="telegram", telegram_id=7)
    fb_uid = Principal(uid="uid-1", provider="google.com")
    fb_verified = Principal(uid="u2", provider="google.com", email="Boss@Example.com", email_verified=True)
    fb_unverified = Principal(uid="u3", provider="password", email="boss@example.com", email_verified=False)
    assert compute_is_admin(tg_admin, **rules)
    assert not compute_is_admin(tg_user, **rules)
    assert compute_is_admin(fb_uid, **rules)
    assert compute_is_admin(fb_verified, **rules)
    assert not compute_is_admin(fb_unverified, **rules)
    # ADMIN_ID bo'sh (0) bo'lsa hech bir Telegram user admin emas
    assert not compute_is_admin(Principal(uid="tg:0", provider="telegram", telegram_id=0),
                                admin_id=0, admin_uids=set(), admin_emails=set())


def test_parse_alert_validation():
    assert parse_alert({"currency": "usd", "direction": "below", "threshold": "12500"}) == (
        {"currency": "USD", "direction": "below", "threshold": 12500.0}, None)
    for body in ({"currency": "XYZ", "threshold": 1}, {"currency": "USD", "threshold": 0},
                 {"currency": "USD", "threshold": "nan"}, {"currency": "USD", "threshold": 5, "direction": "up"},
                 None, []):
        alert, problem = parse_alert(body)
        assert alert is None and problem


# ── aiohttp ilova ─────────────────────────────────────────────────────────────

@pytest.fixture
async def client(aiohttp_client, fake_config):
    from backend.api_server import create_app

    return await aiohttp_client(create_app(bot=None))


async def test_preflight_on_auth_route_answers_before_auth(client):
    response = await client.options("/api/auth/telegram", headers={
        "Origin": GH_ORIGIN,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization, content-type",
    })
    assert response.status == 204
    assert response.headers["Access-Control-Allow-Origin"] == GH_ORIGIN
    assert "POST" in response.headers["Access-Control-Allow-Methods"]
    assert "DELETE" in response.headers["Access-Control-Allow-Methods"]
    assert "Authorization" in response.headers["Access-Control-Allow-Headers"]


async def test_preflight_on_protected_route_without_token(client):
    response = await client.options("/api/user/me", headers={"Origin": "http://localhost:5500"})
    assert response.status == 204
    assert response.headers["Access-Control-Allow-Origin"] == "http://localhost:5500"


async def test_unknown_origin_gets_no_cors_header(client):
    response = await client.options("/api/user/me", headers={"Origin": "https://evil.example.com"})
    assert "Access-Control-Allow-Origin" not in response.headers


async def test_errors_carry_cors_headers_and_json(client):
    response = await client.get("/api/user/me", headers={"Origin": GH_ORIGIN})
    assert response.status == 401
    assert response.headers["Access-Control-Allow-Origin"] == GH_ORIGIN
    assert await response.json() == {"ok": False, "error": "Avtorizatsiya talab etiladi"}

    missing = await client.get("/api/nope", headers={"Origin": GH_ORIGIN})
    assert missing.status == 404
    assert missing.headers["Access-Control-Allow-Origin"] == GH_ORIGIN
    assert (await missing.json())["ok"] is False


async def test_health(client):
    response = await client.get("/health")
    body = await response.json()
    assert response.status == 200 and body["status"] == "ok" and body["time"]


async def test_telegram_login_flow(client):
    init_data = build_init_data(FAKE_BOT_TOKEN, int(time.time()))
    response = await client.post("/api/auth/telegram", json={"initData": init_data},
                                 headers={"Origin": GH_ORIGIN})
    assert response.status == 200
    assert response.headers["Access-Control-Allow-Origin"] == GH_ORIGIN
    body = await response.json()
    assert body["ok"] is True
    assert body["token"].startswith("tg.")
    assert body["user"] == {
        "uid": "tg:777000", "telegram_id": 777000, "name": "Ali Valiyev", "username": "ali_v",
        "photo_url": "https://t.me/i/userpic/320/ali.jpg", "is_admin": False,
    }

    me = await client.get("/api/user/me", headers={"Authorization": f"Bearer {body['token']}"})
    assert me.status == 200
    assert (await me.json())["user"]["uid"] == "tg:777000"

    # DB ulanmagan — yolg'on ok:true emas, 503
    alerts = await client.get("/api/user/alerts", headers={"Authorization": f"Bearer {body['token']}"})
    assert alerts.status == 503
    assert (await alerts.json())["ok"] is False


async def test_telegram_login_rejects_forged_init_data(client):
    init_data = build_init_data("1:another-bot", int(time.time()))
    response = await client.post("/api/auth/telegram", json={"initData": init_data})
    assert response.status == 401
    bad_body = await client.post("/api/auth/telegram", data="not json")
    assert bad_body.status == 400


async def test_admin_endpoint_requires_admin(client):
    init_data = build_init_data(FAKE_BOT_TOKEN, int(time.time()))
    token = (await (await client.post("/api/auth/telegram", json={"initData": init_data})).json())["token"]
    response = await client.get("/api/admin/stats", headers={"Authorization": f"Bearer {token}"})
    assert response.status == 403
    assert (await client.get("/api/admin/stats")).status == 401


async def test_admin_telegram_user_reaches_db_layer(client):
    admin_init = build_init_data(FAKE_BOT_TOKEN, int(time.time()), user={"id": 42, "first_name": "Admin"})
    body = await (await client.post("/api/auth/telegram", json={"initData": admin_init})).json()
    assert body["user"]["is_admin"] is True
    stats = await client.get("/api/admin/stats", headers={"Authorization": f"Bearer {body['token']}"})
    assert stats.status == 503  # admin, lekin DB yo'q


async def test_cron_tick_secret(client, fake_config, monkeypatch):
    assert (await client.post("/api/cron/tick")).status == 404      # CRON_SECRET bo'sh
    monkeypatch.setattr(fake_config, "CRON_SECRET", "s3cret")
    assert (await client.post("/api/cron/tick", headers={"X-Cron-Secret": "wrong"})).status == 403
    response = await client.post("/api/cron/tick", headers={"X-Cron-Secret": "s3cret"})
    assert response.status == 200
    assert await response.json() == {"ok": True, "checked": 0, "sent": 0, "db": False, "bot": False}


async def test_p2p_rejects_bad_type(client):
    response = await client.get("/api/p2p?type=HOLD")
    assert response.status == 400


async def test_p2p_response_shape(client, monkeypatch):
    from backend.api_handlers import BinanceP2PHandler

    ad = {"adv": {"price": "12650.5", "minSingleTransAmount": "100000", "dynamicMaxSingleTransAmount": "5000000"},
          "advertiser": {"nickName": "trader", "monthOrderCount": 321, "monthFinishRate": 0.987}}
    offer = BinanceP2PHandler._offer(ad)
    assert offer == {"price": 12650.5, "min": 100000.0, "max": 5000000.0, "nick": "trader",
                     "orders": 321, "rate": 98.7}

    async def fake_offers(trade_type):
        return [offer]

    monkeypatch.setattr(BinanceP2PHandler, "get_offers", staticmethod(fake_offers))
    body = await (await client.get("/api/p2p?type=sell")).json()
    assert body["ok"] is True and body["type"] == "SELL" and body["offers"] == [offer]
    assert isinstance(body["ts"], int)


async def test_ttl_cache_serves_stale_value_on_failure():
    from backend.api_handlers import TTLCache

    cache = TTLCache(ttl=0, max_stale=60)

    async def good():
        return {"v": 1}

    async def broken():
        raise OSError("tarmoq yo'q")

    assert await cache.get(good) == {"v": 1}
    assert await cache.get(broken) == {"v": 1}      # eski qiymat (max_stale ichida)
    assert await TTLCache(ttl=0).get(broken) is None



async def test_read_json_stops_at_limit_for_chunked_body(aiohttp_client):
    """Content-Length siz (chunked) katta body butunlay xotiraga o'qilmaydi — chegarada to'xtaydi."""
    from aiohttp import web

    seen = {}

    async def handler(request):
        body = await http_utils.read_json(request, max_bytes=4096)
        seen["received"] = request.content.total_bytes
        return web.Response(status=400 if body is None else 204)

    app = web.Application(client_max_size=52 * 1024 * 1024)
    app.router.add_post("/t", handler)
    client = await aiohttp_client(app)

    async def big():
        for _ in range(160):              # 10 MB
            yield b"x" * 65536

    assert (await client.post("/t", data=big())).status == 400
    assert seen["received"] < 1024 * 1024

    async def small():
        yield b'{"visitor_id": "abc"}'

    assert (await client.post("/t", data=small())).status == 204
    assert (await client.post("/t", json={"a": 1})).status == 204
