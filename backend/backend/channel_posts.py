"""
Telegram kanal boshqaruvi (CONTRACT §3.2 "Kanal").

GET    /api/admin/channel              — kanal, avto-post sozlamalari, rejalashtirilgan postlar, oxirgi slotlar
POST   /api/admin/channel/posts        — {text, photo_url?, send_at?: ISO|null} (null = hozir yuborish)
DELETE /api/admin/channel/posts/{id}   — faqat kutilayotgan (pending) post; status 'cancelled' bo'ladi
deliver_due_posts() — vaqti kelgan postlarni yuboradi: cron tick va scheduler (har daqiqa) chaqiradi.
Post avval atomik "egallanadi" (status 'sending'), shuning uchun ikki jarayon uni ikki marta yubormaydi.
"""
import asyncio
import logging
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Tuple
from zoneinfo import ZoneInfo

from aiohttp import web

from backend import audit
from backend import http_utils as http
from backend.admin_auth import require_admin
from backend.app_keys import BOT_KEY
from core.database import DBUnavailable, db
from core.settings import channel_ids, settings

logger = logging.getLogger(__name__)

TASHKENT = ZoneInfo("Asia/Tashkent")
MAX_TEXT = 4096
MAX_CAPTION = 1024             # Telegram rasm izohi chegarasi
MAX_AHEAD = timedelta(days=60)
PAST_TOLERANCE = timedelta(minutes=5)
DELIVER_BATCH = 10
RECENT_SLOTS = 20

_POST_COLUMNS = "id, text, photo_url, send_at, status, sent_at, error, created_by"


def telegram_length(text: str) -> int:
    """
    Telegram matn chegarasini UTF-16 birliklarida sanaydi (emoji va ba'zi belgilar — 2 ta).
    Python len() kod nuqtalarini sanaydi: 4096 "belgi"li emojili matn Telegramda rad etilardi.
    Admin panel ham JS dagi text.length (UTF-16) bilan sanaydi — ikkalasi bir xil natija beradi.
    """
    return len(text.encode("utf-16-le")) // 2


def is_html_error(exc: Exception) -> bool:
    """Telegram matndagi HTML ni tushunmadi (masalan oddiy "<" belgisi yoki yopilmagan teg)."""
    return "parse entities" in str(getattr(exc, "message", "") or exc).lower()


# ── Validatsiya ───────────────────────────────────────────────────────────────

def _parse_send_at(value, now: datetime) -> Tuple[Optional[datetime], Optional[str]]:
    if value is None or value == "":
        return None, None
    if not isinstance(value, str):
        return None, "send_at ISO vaqt bo'lishi kerak"
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None, "send_at ISO vaqt bo'lishi kerak"
    if moment.tzinfo is None:
        # Vaqt mintaqasisiz kelsa — admin Toshkent vaqtini nazarda tutgan
        moment = moment.replace(tzinfo=TASHKENT)
    if moment < now - PAST_TOLERANCE:
        return None, "Bu vaqt o'tib ketgan"
    if moment > now + MAX_AHEAD:
        return None, "Ko'pi bilan 60 kun oldinga rejalashtirish mumkin"
    return moment, None


def parse_post(body, now: Optional[datetime] = None) -> Tuple[Optional[dict], Optional[str]]:
    if not isinstance(body, dict):
        return None, "JSON obyekt kerak"
    now = now or datetime.now(timezone.utc)
    text = body.get("text").strip() if isinstance(body.get("text"), str) else ""
    photo_url = body.get("photo_url") or None
    if photo_url is not None and (not isinstance(photo_url, str) or not photo_url.startswith("https://")
                                  or len(photo_url) > 500):
        return None, "photo_url https:// bilan boshlanadigan havola bo'lishi kerak"
    limit = MAX_CAPTION if photo_url else MAX_TEXT
    if not text or telegram_length(text) > limit:
        return None, f"Matn 1–{limit} belgi bo'lishi kerak"
    send_at, problem = _parse_send_at(body.get("send_at"), now)
    if problem:
        return None, problem
    return {"text": text, "photo_url": photo_url, "send_at": send_at}, None


# ── Yuborish ──────────────────────────────────────────────────────────────────

async def _send_to_channel(bot, channel: str, text: str, photo_url: Optional[str]) -> None:
    """HTML xato bo'lsa (admin matnida yopilmagan teg) — oddiy matn sifatida qayta yuboriladi."""
    from aiogram.exceptions import TelegramBadRequest

    async def send(parse_mode):
        if photo_url:
            await bot.send_photo(channel, photo=photo_url, caption=text, parse_mode=parse_mode)
        else:
            await bot.send_message(channel, text, parse_mode=parse_mode, disable_web_page_preview=False)

    try:
        await send("HTML")
    except TelegramBadRequest:
        await send(None)


async def _deliver_one(bot, channels: List[str], row) -> Tuple[str, Optional[str]]:
    """('sent', None) yoki ('failed', qisqa sabab). Sabab adminga ko'rinadi — exception matni emas."""
    if not channels:
        return "failed", "Kanal sozlanmagan (channel_id)"
    delivered, last_error = 0, None
    for channel in channels:
        try:
            await _send_to_channel(bot, channel, row["text"], row["photo_url"])
            delivered += 1
        except Exception as e:
            last_error = type(e).__name__
            logger.warning("Rejalashtirilgan post %s yuborilmadi (%s): %s", row["id"], channel, last_error)
        await asyncio.sleep(0.3)
    if delivered:
        return "sent", None
    return "failed", f"Telegram rad etdi ({last_error})"


async def deliver_due_posts(bot, channels: Optional[List[str]] = None) -> int:
    """Vaqti kelgan pending postlarni yuboradi; yuborilganlar soni. DB/bot yo'q bo'lsa 0."""
    if bot is None or not db.available:
        return 0
    channels = channel_ids() if channels is None else channels
    try:
        rows = await db.fetch(
            f"""UPDATE scheduled_posts SET status='sending'
                WHERE id IN (SELECT id FROM scheduled_posts
                             WHERE status='pending' AND send_at <= NOW()
                             ORDER BY send_at LIMIT $1 FOR UPDATE SKIP LOCKED)
                RETURNING {_POST_COLUMNS}""",
            DELIVER_BATCH,
        )
    except DBUnavailable:
        return 0
    sent = 0
    for row in rows:
        status, error = await _deliver_one(bot, channels, row)
        sent += status == "sent"
        try:
            await db.execute(
                "UPDATE scheduled_posts SET status=$2, error=$3, sent_at=CASE WHEN $2='sent' THEN NOW() END "
                "WHERE id=$1",
                row["id"], status, error,
            )
        except DBUnavailable:
            logger.error("Post %s holati saqlanmadi", row["id"])
    return sent


# ── Endpointlar ───────────────────────────────────────────────────────────────

async def _scheduled_list() -> list:
    rows = await db.fetch(
        f"""SELECT {_POST_COLUMNS} FROM scheduled_posts
            ORDER BY (status = 'pending') DESC,
                     CASE WHEN status = 'pending' THEN send_at END ASC,
                     send_at DESC
            LIMIT 100"""
    )
    return [dict(r) for r in rows]


@require_admin
async def handle_channel(request: web.Request, principal) -> web.Response:
    await settings.refresh()
    slots = await db.fetch("SELECT slot, sent_at FROM channel_posts ORDER BY sent_at DESC LIMIT $1", RECENT_SLOTS)
    return http.ok(
        channel_id=settings.get("channel_id"),
        channel_url=settings.get("channel_url"),
        auto={"enabled": settings.get("channel_auto_enabled"), "times": settings.get("channel_post_times")},
        scheduled=await _scheduled_list(),
        recent_slots=[dict(r) for r in slots],
    )


@require_admin
async def handle_create_post(request: web.Request, principal) -> web.Response:
    fields, problem = parse_post(await http.read_json(request))
    if problem:
        return http.error(problem, 400)
    send_now = fields["send_at"] is None
    post_id = await db.fetchval(
        """INSERT INTO scheduled_posts(text, photo_url, send_at, status, created_by)
           VALUES($1, $2, COALESCE($3, NOW()), 'pending', $4) RETURNING id""",
        fields["text"], fields["photo_url"], fields["send_at"], principal.display[:120],
    )
    await audit.record(principal, "channel_post.create", str(post_id),
                       {"send_at": fields["send_at"].isoformat() if fields["send_at"] else "now",
                        "has_photo": bool(fields["photo_url"])})
    bot = request.app.get(BOT_KEY)
    if send_now and bot is not None:
        await settings.refresh()
        await deliver_due_posts(bot, channel_ids())
    status = await db.fetchval("SELECT status FROM scheduled_posts WHERE id=$1", post_id)
    return http.ok(id=post_id, status=status)


@require_admin
async def handle_delete_post(request: web.Request, principal) -> web.Response:
    raw = request.match_info.get("post_id", "")
    # isdecimal: "²" kabi belgilar isdigit() dan o'tadi, lekin int() da yiqilib 500 berardi
    if not raw.isdecimal() or len(raw) > 18:
        return http.error("id noto'g'ri", 400)
    post_id = int(raw)
    cancelled = await db.fetchval(
        "UPDATE scheduled_posts SET status='cancelled' WHERE id=$1 AND status='pending' RETURNING id", post_id,
    )
    if cancelled is None:
        exists = await db.fetchval("SELECT status FROM scheduled_posts WHERE id=$1", post_id)
        if exists is None:
            return http.error("Post topilmadi", 404)
        return http.error("Faqat kutilayotgan postni o'chirish mumkin", 400)
    await audit.record(principal, "channel_post.delete", str(post_id))
    return http.ok()


def register_routes(app: web.Application) -> None:
    app.router.add_get("/api/admin/channel", handle_channel)
    app.router.add_post("/api/admin/channel/posts", handle_create_post)
    app.router.add_delete(r"/api/admin/channel/posts/{post_id}", handle_delete_post)
