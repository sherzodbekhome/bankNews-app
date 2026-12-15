"""
asyncpg orqali PostgreSQL ulanishi.

Ikki xil xatti-harakat:
  • Bot tomoni (foydalanuvchi tracking, log) — DB bo'lmasa jimgina o'tkazib yuboradi,
    chunki bot DB'siz ham kurslarni ko'rsata oladi.
  • Web API tomoni — DB bo'lmasa DBUnavailable ko'taradi, handler esa 503 qaytaradi
    (yolg'on "ok: true" emas).
"""
import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

logger = logging.getLogger(__name__)

try:
    import asyncpg
    _ASYNCPG = True
except ImportError:
    asyncpg = None
    _ASYNCPG = False
    logger.warning("asyncpg o'rnatilmagan — DB ishlamaydi")


class DBUnavailable(RuntimeError):
    """DB ulanmagan yoki so'rov bajarilmadi — API 503 qaytarishi kerak."""


# Barcha buyruqlar idempotent: qayta ishga tushganda mavjud jadvallar buzilmaydi
_SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    user_id     BIGINT PRIMARY KEY,
    username    TEXT,
    first_name  TEXT,
    language_code TEXT DEFAULT 'uz',
    created_at  TIMESTAMPTZ DEFAULT NOW(),
    last_active TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_actions (
    id          BIGSERIAL PRIMARY KEY,
    user_id     BIGINT,
    command     TEXT,
    action      TEXT,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_actions_user ON user_actions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_actions_ts   ON user_actions(created_at);

CREATE TABLE IF NOT EXISTS errors (
    id            BIGSERIAL PRIMARY KEY,
    error_type    TEXT,
    error_message TEXT,
    component     TEXT,
    severity      TEXT DEFAULT 'error',
    reported      BOOLEAN DEFAULT FALSE,
    created_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bank_rates (
    currency   TEXT PRIMARY KEY,
    buy        NUMERIC,
    sell       NUMERIC,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS web_users (
    uid        TEXT PRIMARY KEY,
    email      TEXT,
    name       TEXT,
    picture    TEXT,
    provider   TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    last_seen  TIMESTAMPTZ DEFAULT NOW()
);
-- Telegram orqali kirganlarga bot xabar yubora olishi uchun bog'lanish
ALTER TABLE web_users ADD COLUMN IF NOT EXISTS telegram_id BIGINT;
ALTER TABLE web_users ADD COLUMN IF NOT EXISTS username TEXT;
CREATE INDEX IF NOT EXISTS idx_web_users_tg ON web_users(telegram_id);

CREATE TABLE IF NOT EXISTS web_alerts (
    id         BIGSERIAL PRIMARY KEY,
    uid        TEXT NOT NULL,
    currency   TEXT NOT NULL,
    direction  TEXT NOT NULL,
    threshold  NUMERIC NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_web_alerts_uid ON web_alerts(uid);
-- Yuborilgan ogohlantirish o'chiriladi (qayta yuborilmasin)
ALTER TABLE web_alerts ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE web_alerts ADD COLUMN IF NOT EXISTS triggered_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS web_portfolios (
    uid        TEXT PRIMARY KEY,
    portfolio  JSONB DEFAULT '[]',
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Kanal postlari: bir slot (masalan morning_rates_2026-11-17) faqat bir marta yuboriladi
CREATE TABLE IF NOT EXISTS channel_posts (
    slot    TEXT PRIMARY KEY,
    sent_at TIMESTAMPTZ DEFAULT NOW()
);
"""


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _alert_row(row) -> Dict:
    created = row.get("created_at")
    return {
        "id": row["id"],
        "currency": row["currency"],
        "direction": row["direction"],
        "threshold": float(row["threshold"]),
        "created_at": created.isoformat() if created else None,
    }


class Database:
    def __init__(self):
        self._pool = None

    # ── Ulanish ────────────────────────────────────────────────────────────────

    async def connect(self, dsn: str):
        if not _ASYNCPG or not dsn:
            logger.warning("DB o'chiq (DATABASE_URL bo'sh yoki asyncpg yo'q)")
            return
        try:
            # timeout — DB javob bermasa server ishga tushishi uzoq kutib qolmasin
            self._pool = await asyncpg.create_pool(
                dsn,
                min_size=1,
                max_size=10,
                timeout=10,
                command_timeout=30,
                max_inactive_connection_lifetime=300,
            )
            async with self._pool.acquire() as conn:
                await conn.execute(_SCHEMA)
            logger.info("PostgreSQL ulanish muvaffaqiyatli")
        except Exception as e:
            # Xato matnida DSN (parol) bo'lishi mumkin — faqat turini yozamiz
            logger.error("DB ulanish xatosi: %s", type(e).__name__)
            self._pool = None

    async def close(self):
        if self._pool:
            await self._pool.close()
            self._pool = None
            logger.info("DB ulanish yopildi")

    @property
    def available(self) -> bool:
        return self._pool is not None

    def _ok(self) -> bool:
        return self._pool is not None

    async def _web(self, method: str, query: str, *args):
        """Web API so'rovi: DB yo'q yoki xato bo'lsa DBUnavailable (handler 503 qaytaradi)."""
        if self._pool is None:
            raise DBUnavailable("DB ulanmagan")
        try:
            async with self._pool.acquire() as conn:
                return await getattr(conn, method)(query, *args)
        except Exception as e:
            logger.error("DB so'rov xatosi (%s): %s", method, type(e).__name__)
            raise DBUnavailable(type(e).__name__) from e

    # ── Bot foydalanuvchilari ──────────────────────────────────────────────────

    async def add_or_update_user(
        self,
        user_id: int,
        username: Optional[str] = None,
        first_name: Optional[str] = None,
        language_code: str = "uz",
    ):
        if not self._ok():
            return
        try:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO users(user_id, username, first_name, language_code, last_active)
                    VALUES($1,$2,$3,$4,NOW())
                    ON CONFLICT(user_id) DO UPDATE
                      SET username=EXCLUDED.username,
                          first_name=EXCLUDED.first_name,
                          language_code=EXCLUDED.language_code,
                          last_active=NOW()
                    """,
                    user_id, username, first_name, language_code,
                )
        except Exception as e:
            logger.error("add_or_update_user: %s", type(e).__name__)

    async def get_broadcast_user_ids(self, lang: str = "all", days: int = 90) -> List[int]:
        """Son `days` kun aktiv user_id lar; til filtri SQL ichida (har user uchun alohida so'rovsiz)."""
        since = _utcnow() - timedelta(days=days)
        if lang and lang != "all":
            rows = await self._web(
                "fetch",
                "SELECT user_id FROM users WHERE last_active > $1 AND COALESCE(language_code,'uz') = $2",
                since, lang,
            )
        else:
            rows = await self._web("fetch", "SELECT user_id FROM users WHERE last_active > $1", since)
        return [r["user_id"] for r in rows]

    async def get_active_users_count(self, hours: int = 24) -> int:
        since = _utcnow() - timedelta(hours=hours)
        return await self._web("fetchval", "SELECT COUNT(*) FROM users WHERE last_active > $1", since) or 0

    # ── Harakatlar va xatolar logi ─────────────────────────────────────────────

    async def log_user_action(self, user_id: int, command: Optional[str] = None, action: Optional[str] = None):
        if not self._ok():
            return
        try:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    "INSERT INTO user_actions(user_id,command,action) VALUES($1,$2,$3)",
                    user_id, command, action,
                )
        except Exception as e:
            logger.error("log_user_action: %s", type(e).__name__)

    async def log_error(self, error_type: str, error_message: str, component: str = "", severity: str = "error"):
        if not self._ok():
            return
        try:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    "INSERT INTO errors(error_type,error_message,component,severity) VALUES($1,$2,$3,$4)",
                    error_type, (error_message or "")[:2000], component, severity,
                )
        except Exception as e:
            logger.error("log_error: %s", type(e).__name__)

    async def cleanup_old_data(self, days: int = 30):
        """user_actions va boshqa loglar cheksiz o'smasligi uchun scheduler har kuni chaqiradi."""
        if not self._ok():
            return
        try:
            cutoff = _utcnow() - timedelta(days=days)
            async with self._pool.acquire() as conn:
                await conn.execute("DELETE FROM user_actions WHERE created_at < $1", cutoff)
                await conn.execute("DELETE FROM errors WHERE created_at < $1", cutoff)
                await conn.execute("DELETE FROM channel_posts WHERE sent_at < $1", cutoff)
                await conn.execute(
                    "DELETE FROM web_alerts WHERE active = FALSE AND triggered_at < $1", cutoff
                )
            logger.info("Eski ma'lumotlar tozalandi (%s kundan eski)", days)
        except Exception as e:
            logger.error("cleanup_old_data: %s", type(e).__name__)

    # ── Bank kurslari (admin qo'lda kiritadi: bot /admin va POST /api/admin/rate) ──

    async def get_bank_rates(self) -> Dict:
        if not self._ok():
            return {}
        try:
            async with self._pool.acquire() as conn:
                rows = await conn.fetch("SELECT * FROM bank_rates")
            return {
                r["currency"]: {
                    "buy": float(r["buy"]) if r["buy"] else 0,
                    "sell": float(r["sell"]) if r["sell"] else 0,
                    "updated": r["updated_at"].strftime("%H:%M %d.%m.%Y") if r["updated_at"] else "",
                }
                for r in rows
            }
        except Exception as e:
            logger.error("get_bank_rates: %s", type(e).__name__)
            return {}

    async def save_bank_rate(self, currency: str, buy: float, sell: float):
        await self._web(
            "execute",
            """INSERT INTO bank_rates(currency,buy,sell,updated_at)
               VALUES($1,$2,$3,NOW())
               ON CONFLICT(currency) DO UPDATE SET buy=$2, sell=$3, updated_at=NOW()""",
            currency.upper(), buy, sell,
        )

    # ── Kanal post slotlari ───────────────────────────────────────────────────

    async def claim_post_slot(self, slot: str) -> bool:
        """Slotni atomik egallaydi: True — shu jarayon yuboradi, False — allaqachon olingan."""
        value = await self._web(
            "fetchval",
            "INSERT INTO channel_posts(slot) VALUES($1) ON CONFLICT DO NOTHING RETURNING slot",
            slot,
        )
        return value is not None

    async def release_post_slot(self, slot: str):
        # Post umuman yuborilmagan bo'lsa slotni bo'shatamiz — keyingi tick qayta urinadi
        await self._web("execute", "DELETE FROM channel_posts WHERE slot=$1", slot)

    # ── Web foydalanuvchilar ───────────────────────────────────────────────────

    async def upsert_web_user(
        self,
        uid: str,
        email: str = "",
        name: str = "",
        picture: str = "",
        provider: str = "",
        telegram_id: Optional[int] = None,
        username: str = "",
    ):
        # telegram_id faqat yangi qiymat kelganda yoziladi (Firebase login uni o'chirmasin)
        await self._web(
            "execute",
            """INSERT INTO web_users(uid,email,name,picture,provider,telegram_id,username,last_seen)
               VALUES($1,$2,$3,$4,$5,$6,$7,NOW())
               ON CONFLICT(uid) DO UPDATE
                 SET email=$2, name=$3, picture=$4, provider=$5,
                     telegram_id=COALESCE($6, web_users.telegram_id),
                     username=COALESCE(NULLIF($7,''), web_users.username),
                     last_seen=NOW()""",
            uid, email, name, picture, provider, telegram_id, username,
        )

    async def get_web_user(self, uid: str) -> Optional[Dict]:
        row = await self._web("fetchrow", "SELECT * FROM web_users WHERE uid=$1", uid)
        return dict(row) if row else None

    async def get_web_users_count(self) -> int:
        return await self._web("fetchval", "SELECT COUNT(*) FROM web_users") or 0

    async def get_web_alerts_count(self) -> int:
        return await self._web("fetchval", "SELECT COUNT(*) FROM web_alerts WHERE active") or 0

    # ── Web ogohlantirishlar ───────────────────────────────────────────────────

    async def get_user_alerts(self, uid: str) -> List[Dict]:
        rows = await self._web(
            "fetch",
            "SELECT id, currency, direction, threshold, created_at FROM web_alerts "
            "WHERE uid=$1 AND active ORDER BY created_at",
            uid,
        )
        return [_alert_row(dict(r)) for r in rows]

    async def count_user_alerts(self, uid: str) -> int:
        return await self._web(
            "fetchval", "SELECT COUNT(*) FROM web_alerts WHERE uid=$1 AND active", uid
        ) or 0

    async def add_user_alert(self, uid: str, currency: str, direction: str, threshold: float) -> int:
        return await self._web(
            "fetchval",
            "INSERT INTO web_alerts(uid,currency,direction,threshold) VALUES($1,$2,$3,$4) RETURNING id",
            uid, currency.upper(), direction, threshold,
        )

    async def delete_user_alert(self, uid: str, alert_id: int) -> bool:
        result = await self._web(
            "execute", "DELETE FROM web_alerts WHERE id=$1 AND uid=$2", int(alert_id), uid
        )
        # asyncpg "DELETE <n>" matnini qaytaradi
        return str(result).strip() != "DELETE 0"

    async def get_deliverable_alerts(self) -> List[Dict]:
        """Faol va egasi Telegram bilan bog'langan ogohlantirishlar (bot yubora oladi)."""
        rows = await self._web(
            "fetch",
            """SELECT a.id, a.uid, a.currency, a.direction, a.threshold, u.telegram_id
               FROM web_alerts a JOIN web_users u ON u.uid = a.uid
               WHERE a.active AND u.telegram_id IS NOT NULL
               ORDER BY a.id""",
        )
        return [{**_alert_row(dict(r)), "telegram_id": r["telegram_id"]} for r in rows]

    async def claim_alert(self, alert_id: int) -> bool:
        """Ogohlantirishni atomik o'chiradi — ikki jarayon bitta xabarni ikki marta yubormaydi."""
        value = await self._web(
            "fetchval",
            "UPDATE web_alerts SET active=FALSE, triggered_at=NOW() WHERE id=$1 AND active RETURNING id",
            alert_id,
        )
        return value is not None

    async def reactivate_alert(self, alert_id: int):
        await self._web(
            "execute", "UPDATE web_alerts SET active=TRUE, triggered_at=NULL WHERE id=$1", alert_id
        )

    # ── Web portfel ────────────────────────────────────────────────────────────

    async def get_web_portfolio(self, uid: str) -> Dict:
        row = await self._web(
            "fetchrow", "SELECT portfolio, updated_at FROM web_portfolios WHERE uid=$1", uid
        )
        if not row:
            return {"portfolio": [], "updated_at": None}
        value = row["portfolio"]
        portfolio = json.loads(value) if isinstance(value, str) else (value or [])
        return {"portfolio": portfolio, "updated_at": row["updated_at"]}

    async def save_web_portfolio(self, uid: str, portfolio: List):
        await self._web(
            "execute",
            """INSERT INTO web_portfolios(uid,portfolio,updated_at)
               VALUES($1,$2,NOW())
               ON CONFLICT(uid) DO UPDATE SET portfolio=$2, updated_at=NOW()""",
            uid, json.dumps(portfolio, ensure_ascii=False),
        )


db = Database()
