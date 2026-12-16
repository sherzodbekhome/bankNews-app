"""
Telegram Mini App initData tekshiruvi va stateless "tg." sessiya tokenlari.

initData tekshiruvi Telegram hujjatiga aynan mos:
https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
  secret_key = HMAC_SHA256(key="WebAppData", msg=BOT_TOKEN)
  hash       = hex(HMAC_SHA256(key=secret_key, msg=data_check_string))
  data_check_string = "hash" dan boshqa barcha maydonlar, alifbo tartibida, "key=value" + "\n"
"""
import base64
import hashlib
import hmac
import json
import time
from typing import Optional
from urllib.parse import parse_qsl

INIT_DATA_MAX_AGE = 24 * 3600          # CONTRACT §3: 24 soatdan eski initData rad etiladi
SESSION_TTL = 30 * 24 * 3600           # tg. token 30 kun amal qiladi
TOKEN_PREFIX = "tg."
_CLOCK_SKEW = 300                      # mijoz soati biroz oldinda bo'lishiga ruxsat


class InitDataError(ValueError):
    """initData noto'g'ri — sababi .reason da (log uchun, mijozga ko'rsatilmaydi)."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


# ── initData ──────────────────────────────────────────────────────────────────

def _parse_init_data(init_data: str) -> dict:
    try:
        pairs = parse_qsl(init_data, keep_blank_values=True, strict_parsing=True)
    except ValueError as exc:
        raise InitDataError("malformed") from exc
    fields = dict(pairs)
    if len(fields) != len(pairs):
        # Takroriy kalitlar — soxtalashtirish urinishi bo'lishi mumkin
        raise InitDataError("duplicate_keys")
    return fields


def _data_check_string(fields: dict) -> str:
    return "\n".join(f"{key}={fields[key]}" for key in sorted(fields) if key != "hash")


def compute_init_data_hash(fields: dict, bot_token: str) -> str:
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    check = _data_check_string(fields).encode()
    return hmac.new(secret_key, check, hashlib.sha256).hexdigest()


def _check_auth_date(fields: dict, max_age: int, now: float) -> None:
    try:
        auth_date = int(fields.get("auth_date", ""))
    except ValueError as exc:
        raise InitDataError("no_auth_date") from exc
    if now - auth_date > max_age:
        raise InitDataError("expired")
    if auth_date - now > _CLOCK_SKEW:
        raise InitDataError("future_auth_date")


def _parse_user(fields: dict) -> dict:
    try:
        user = json.loads(fields.get("user", ""))
    except ValueError as exc:
        raise InitDataError("no_user") from exc
    if not isinstance(user, dict) or not isinstance(user.get("id"), int):
        raise InitDataError("no_user")
    return user


def verify_init_data(
    init_data: str,
    bot_token: str,
    max_age: int = INIT_DATA_MAX_AGE,
    now: Optional[float] = None,
) -> dict:
    """To'g'ri bo'lsa Telegram user dict qaytaradi, aks holda InitDataError."""
    if not init_data or not bot_token:
        raise InitDataError("empty")
    fields = _parse_init_data(init_data)
    received = fields.get("hash", "")
    if not received:
        raise InitDataError("no_hash")
    expected = compute_init_data_hash(fields, bot_token)
    # bytes bilan solishtiramiz: str holida ASCII bo'lmagan hash TypeError (500) berardi
    if not hmac.compare_digest(expected.encode(), received.lower().encode()):
        raise InitDataError("bad_hash")
    _check_auth_date(fields, max_age, time.time() if now is None else now)
    return _parse_user(fields)


# ── Telegram Login Widget (sayt) ──────────────────────────────────────────────
# https://core.telegram.org/widgets/login#checking-authorization
#   secret_key = SHA256(BOT_TOKEN)   (Mini App dagidan farqli: HMAC("WebAppData") emas)
#   hash       = hex(HMAC_SHA256(key=secret_key, msg=data_check_string))

WIDGET_MAX_FIELDS = 16


def compute_widget_hash(fields: dict, bot_token: str) -> str:
    secret_key = hashlib.sha256(bot_token.encode()).digest()
    return hmac.new(secret_key, _data_check_string(fields).encode(), hashlib.sha256).hexdigest()


def _widget_fields(data: dict) -> dict:
    """JSON → {key: str}. null tashlanadi (JS dagi yo'q maydon); obyekt/bool — soxta so'rov."""
    if not isinstance(data, dict) or not data or len(data) > WIDGET_MAX_FIELDS:
        raise InitDataError("malformed")
    fields = {}
    for key, value in data.items():
        if value is None:
            continue
        if isinstance(value, bool) or not isinstance(value, (str, int)) or len(str(value)) > 1024:
            raise InitDataError("bad_field")
        fields[str(key)] = str(value)
    return fields


def verify_login_widget(
    data: dict,
    bot_token: str,
    max_age: int = INIT_DATA_MAX_AGE,
    now: Optional[float] = None,
) -> dict:
    """To'g'ri bo'lsa initData dagi kabi user dict ({id, first_name, ...}), aks holda InitDataError."""
    if not bot_token:
        raise InitDataError("empty")
    fields = _widget_fields(data)
    received = fields.get("hash", "")
    if not received:
        raise InitDataError("no_hash")
    expected = compute_widget_hash(fields, bot_token)
    if not hmac.compare_digest(expected.encode(), received.lower().encode()):
        raise InitDataError("bad_hash")
    _check_auth_date(fields, max_age, time.time() if now is None else now)
    try:
        user = {"id": int(fields["id"])}
    except (KeyError, ValueError) as exc:
        raise InitDataError("no_user") from exc
    for key in ("first_name", "last_name", "username", "photo_url"):
        if fields.get(key):
            user[key] = fields[key]
    return user


def display_name(user: dict) -> str:
    parts = [user.get("first_name") or "", user.get("last_name") or ""]
    return " ".join(p for p in parts if p).strip() or user.get("username") or "Telegram"


# ── tg. sessiya tokeni ────────────────────────────────────────────────────────

def _b64encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _b64decode(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _sign(payload_b64: str, secret: str) -> str:
    message = (TOKEN_PREFIX + payload_b64).encode()
    return _b64encode(hmac.new(secret.encode(), message, hashlib.sha256).digest())


def make_session_token(user: dict, secret: str, ttl: int = SESSION_TTL, now: Optional[float] = None) -> str:
    """Telegram user ma'lumotidan imzolangan stateless token yasaydi."""
    if not secret:
        raise ValueError("session secret bo'sh")
    issued = int(time.time() if now is None else now)
    payload = {
        "tid": int(user["id"]),
        "n": display_name(user)[:64],
        "u": (user.get("username") or "")[:64],
        "p": (user.get("photo_url") or "")[:512],
        "iat": issued,
        "exp": issued + ttl,
    }
    body = _b64encode(json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode())
    return f"{TOKEN_PREFIX}{body}.{_sign(body, secret)}"


def read_session_token(token: str, secret: str, now: Optional[float] = None) -> Optional[dict]:
    """Imzo va muddat to'g'ri bo'lsa payload dict, aks holda None."""
    if not secret or not token or not token.startswith(TOKEN_PREFIX):
        return None
    try:
        body, signature = token[len(TOKEN_PREFIX):].split(".", 1)
    except ValueError:
        return None
    # Imzo foydalanuvchidan keladi — ASCII bo'lmasa ham 401 bo'lsin, 500 emas
    if not hmac.compare_digest(_sign(body, secret).encode(), signature.encode()):
        return None
    try:
        payload = json.loads(_b64decode(body))
    except (ValueError, UnicodeDecodeError):
        return None
    current = time.time() if now is None else now
    if not isinstance(payload, dict) or int(payload.get("exp", 0)) < current:
        return None
    return payload
