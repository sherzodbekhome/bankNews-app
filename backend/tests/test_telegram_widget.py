"""
Telegram Login Widget (CONTRACT §3.1): https://core.telegram.org/widgets/login#checking-authorization
secret_key = SHA256(bot_token); hash = HMAC_SHA256(data_check_string, secret_key); 24 soatdan eski — rad.
"""
import hashlib
import hmac
import time

import pytest

from backend.telegram_auth import InitDataError, verify_login_widget
from tests.conftest import FAKE_BOT_TOKEN, auth_header

WIDGET_USER = {"id": 777001, "first_name": "Vali", "last_name": "Karimov", "username": "vali_k",
               "photo_url": "https://t.me/i/userpic/320/vali.jpg"}


def sign_widget(bot_token: str, auth_date: int, user: dict = WIDGET_USER) -> dict:
    """Telegram hujjatidagi algoritm bo'yicha mustaqil imzolangan widget ma'lumoti."""
    fields = {**user, "auth_date": auth_date}
    check = "\n".join(f"{k}={fields[k]}" for k in sorted(fields))
    secret = hashlib.sha256(bot_token.encode()).digest()
    return {**fields, "hash": hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()}


def test_valid_widget_data():
    user = verify_login_widget(sign_widget(FAKE_BOT_TOKEN, int(time.time()) - 30), FAKE_BOT_TOKEN)
    assert user == WIDGET_USER


def test_widget_optional_fields_and_nulls():
    minimal = {"id": 5, "first_name": "Ali"}
    data = sign_widget(FAKE_BOT_TOKEN, int(time.time()), user=minimal)
    data["last_name"] = None                     # JS klient null yuborsa — tekshiruvga kirmaydi
    assert verify_login_widget(data, FAKE_BOT_TOKEN) == minimal


@pytest.mark.parametrize("mutate, reason", [
    (lambda d: d.update(id=42), "bad_hash"),                          # boshqa (admin) id ga almashtirish
    (lambda d: d.update(hash="0" * 64), "bad_hash"),
    (lambda d: d.pop("hash"), "no_hash"),
    (lambda d: d.update(first_name={"x": 1}), "bad_field"),
    (lambda d: d.update(id=True), "bad_field"),
])
def test_forged_widget_data_is_rejected(mutate, reason):
    data = sign_widget(FAKE_BOT_TOKEN, int(time.time()))
    mutate(data)
    with pytest.raises(InitDataError) as exc:
        verify_login_widget(data, FAKE_BOT_TOKEN)
    assert exc.value.reason == reason


def test_widget_signed_by_other_bot_or_mini_app_algorithm_is_rejected():
    with pytest.raises(InitDataError):
        verify_login_widget(sign_widget("999:another-bot", int(time.time())), FAKE_BOT_TOKEN)
    # Mini App algoritmi (HMAC "WebAppData") bilan imzolangan ma'lumot widget sifatida o'tmasligi kerak
    fields = {**WIDGET_USER, "auth_date": int(time.time())}
    check = "\n".join(f"{k}={fields[k]}" for k in sorted(fields))
    secret = hmac.new(b"WebAppData", FAKE_BOT_TOKEN.encode(), hashlib.sha256).digest()
    fields["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    with pytest.raises(InitDataError):
        verify_login_widget(fields, FAKE_BOT_TOKEN)


def test_expired_widget_data_is_rejected():
    with pytest.raises(InitDataError) as exc:
        verify_login_widget(sign_widget(FAKE_BOT_TOKEN, int(time.time()) - 25 * 3600), FAKE_BOT_TOKEN)
    assert exc.value.reason == "expired"


async def test_widget_endpoint_matches_mini_app_response(api):
    response = await api.post("/api/auth/telegram-widget", json=sign_widget(FAKE_BOT_TOKEN, int(time.time())))
    assert response.status == 200
    body = await response.json()
    assert body["ok"] is True and body["token"].startswith("tg.")
    assert body["user"] == {"uid": "tg:777001", "telegram_id": 777001, "name": "Vali Karimov",
                            "username": "vali_k", "photo_url": "https://t.me/i/userpic/320/vali.jpg",
                            "is_admin": False}
    me = await api.get("/api/user/me", headers=auth_header(body["token"]))
    assert (await me.json())["user"]["uid"] == "tg:777001"


async def test_widget_endpoint_rejects_bad_input(api):
    expired = sign_widget(FAKE_BOT_TOKEN, int(time.time()) - 25 * 3600)
    assert (await api.post("/api/auth/telegram-widget", json=expired)).status == 401
    forged = {**sign_widget(FAKE_BOT_TOKEN, int(time.time())), "id": 42}
    assert (await api.post("/api/auth/telegram-widget", json=forged)).status == 401
    assert (await api.post("/api/auth/telegram-widget", data="nope")).status == 400


async def test_widget_login_saves_site_user_but_not_bot_user(pg, api):
    response = await api.post("/api/auth/telegram-widget", json=sign_widget(FAKE_BOT_TOKEN, int(time.time())))
    assert response.status == 200
    row = await pg.fetchrow("SELECT * FROM web_users WHERE uid='tg:777001'")
    assert row["provider"] == "telegram" and row["telegram_id"] == 777001
    # Botga /start bosmagan bo'lishi mumkin — broadcast ro'yxatiga qo'shilmaydi
    assert await pg.fetchval("SELECT COUNT(*) FROM users") == 0


async def test_blocked_user_cannot_use_widget(pg, api):
    await pg.execute("INSERT INTO web_users(uid, provider, telegram_id, blocked) VALUES('tg:777001','telegram',777001,TRUE)")
    response = await api.post("/api/auth/telegram-widget", json=sign_widget(FAKE_BOT_TOKEN, int(time.time())))
    assert response.status == 403 and (await response.json())["code"] == "blocked"
