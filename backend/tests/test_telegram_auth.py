"""initData tekshiruvi (Telegram Mini Apps spec) va tg. sessiya tokeni."""
import hashlib
import hmac
import json
import time
from urllib.parse import parse_qsl, urlencode

import pytest

from backend.telegram_auth import (
    InitDataError,
    make_session_token,
    read_session_token,
    verify_init_data,
)
from tests.conftest import FAKE_BOT_TOKEN

USER = {"id": 777000, "first_name": "Ali", "last_name": "Valiyev", "username": "ali_v",
        "language_code": "uz", "photo_url": "https://t.me/i/userpic/320/ali.jpg"}


def build_init_data(bot_token: str, auth_date: int, user: dict = USER, extra: dict = None) -> str:
    """Telegram hujjatidagi algoritm bo'yicha mustaqil ravishda imzolangan initData yasaydi."""
    fields = {
        "query_id": "AAHdF6IQAAAAAN0XohDhrOrc",
        "user": json.dumps(user, separators=(",", ":"), ensure_ascii=False),
        "auth_date": str(auth_date),
        "signature": "c2lnbmF0dXJlLWZvci10aGlyZC1wYXJ0aWVz",
        **(extra or {}),
    }
    check_string = "\n".join(f"{k}={fields[k]}" for k in sorted(fields))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    fields["hash"] = hmac.new(secret, check_string.encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


def test_valid_init_data_returns_user():
    init_data = build_init_data(FAKE_BOT_TOKEN, int(time.time()) - 60)
    user = verify_init_data(init_data, FAKE_BOT_TOKEN)
    assert user["id"] == 777000
    assert user["username"] == "ali_v"


def test_tampered_init_data_is_rejected():
    init_data = build_init_data(FAKE_BOT_TOKEN, int(time.time()))
    fields = dict(parse_qsl(init_data))
    # Hujumchi user id ni adminnikiga almashtiradi, eski hash qoladi
    fields["user"] = json.dumps({**USER, "id": 42}, separators=(",", ":"))
    tampered = urlencode(fields)
    with pytest.raises(InitDataError) as exc:
        verify_init_data(tampered, FAKE_BOT_TOKEN)
    assert exc.value.reason == "bad_hash"


def test_wrong_bot_token_is_rejected():
    init_data = build_init_data("999:other-bot-token", int(time.time()))
    with pytest.raises(InitDataError) as exc:
        verify_init_data(init_data, FAKE_BOT_TOKEN)
    assert exc.value.reason == "bad_hash"


def test_expired_init_data_is_rejected():
    init_data = build_init_data(FAKE_BOT_TOKEN, int(time.time()) - 25 * 3600)
    with pytest.raises(InitDataError) as exc:
        verify_init_data(init_data, FAKE_BOT_TOKEN)
    assert exc.value.reason == "expired"


def test_future_auth_date_is_rejected():
    init_data = build_init_data(FAKE_BOT_TOKEN, int(time.time()) + 3600)
    with pytest.raises(InitDataError) as exc:
        verify_init_data(init_data, FAKE_BOT_TOKEN)
    assert exc.value.reason == "future_auth_date"


@pytest.mark.parametrize("raw", ["", "hash=abc", "user=%7B%7D&auth_date=1", "garbage"])
def test_malformed_init_data_is_rejected(raw):
    with pytest.raises(InitDataError):
        verify_init_data(raw, FAKE_BOT_TOKEN)


def test_duplicate_keys_are_rejected():
    init_data = build_init_data(FAKE_BOT_TOKEN, int(time.time()))
    with pytest.raises(InitDataError) as exc:
        verify_init_data(init_data + "&auth_date=1", FAKE_BOT_TOKEN)
    assert exc.value.reason == "duplicate_keys"


# ── tg. sessiya tokeni ────────────────────────────────────────────────────────

SECRET = "session-secret-for-tests"


def test_session_token_roundtrip():
    token = make_session_token(USER, SECRET)
    assert token.startswith("tg.")
    payload = read_session_token(token, SECRET)
    assert payload["tid"] == 777000
    assert payload["n"] == "Ali Valiyev"
    assert payload["exp"] - payload["iat"] == 30 * 24 * 3600


def test_session_token_expires_after_30_days():
    issued = time.time() - 31 * 24 * 3600
    token = make_session_token(USER, SECRET, now=issued)
    assert read_session_token(token, SECRET) is None
    assert read_session_token(token, SECRET, now=issued + 29 * 24 * 3600) is not None


def test_session_token_rejects_tampering_and_wrong_secret():
    token = make_session_token(USER, SECRET)
    body, signature = token[3:].split(".")
    forged_body = body[:-2] + ("AA" if body[-2:] != "AA" else "BB")
    assert read_session_token(f"tg.{forged_body}.{signature}", SECRET) is None
    assert read_session_token(token, "another-secret") is None
    assert read_session_token(token, "") is None
    assert read_session_token("tg.not-a-token", SECRET) is None
    assert read_session_token("firebase-id-token", SECRET) is None


def test_non_ascii_hash_or_signature_is_rejected_not_crashing():
    # Oldin hmac.compare_digest(str, str) ASCII bo'lmagan qiymatda TypeError berib, 500 qaytarardi
    init_data = build_init_data(FAKE_BOT_TOKEN, int(time.time()))
    fields = dict(parse_qsl(init_data))
    fields["hash"] = "é" * 64
    with pytest.raises(InitDataError):
        verify_init_data(urlencode(fields), FAKE_BOT_TOKEN)
    token = make_session_token(USER, SECRET)
    body = token[3:].split(".")[0]
    assert read_session_token(f"tg.{body}.подпись", SECRET) is None
