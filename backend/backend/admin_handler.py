"""
Admin API (CONTRACT §3 Admin) — is_admin server tomonida hisoblanadi.

GET  /api/admin/stats                  — statistika
POST /api/admin/broadcast              — Telegram broadcast (fon vazifasi, 202 + job_id)
GET  /api/admin/broadcast/{job_id}     — broadcast holati
POST /api/admin/rate                   — bank kursini qo'lda kiritish (bot /admin bilan bir jadval)
"""
import asyncio
import functools
import hashlib
import logging
import os
import time
import uuid
from typing import Awaitable, Callable, Optional

from aiohttp import web

from backend import http_utils as http
from backend.app_keys import BOT_KEY
from backend.auth_handler import ALERT_CURRENCIES, DB_DOWN, UNAUTHORIZED, authenticate
from core import config
from core.database import DBUnavailable, db

logger = logging.getLogger(__name__)

# Telegram bot API orqali yuklash chegarasi 50 MB
MAX_MEDIA_BYTES = 50 * 1024 * 1024
VIDEO_EXTENSIONS = (".mp4", ".mov", ".avi", ".mkv", ".webm")
SEND_INTERVAL = 0.05          # ~20 xabar/sek — Telegram chegarasi (30/sek) dan past
DUPLICATE_WINDOW = 120        # shu vaqt ichida aynan bir xil broadcast qayta yuborilmaydi

_jobs: dict = {}              # job_id -> holat
_recent: dict = {}            # fingerprint -> (job_id, vaqt)
_tasks: set = set()           # fon vazifalariga havola (GC yo'q qilmasin)


def require_admin(handler):
    """401 — token yo'q/noto'g'ri, 403 — admin emas, 503 — DB yo'q."""
    @functools.wraps(handler)
    async def wrapper(request: web.Request):
        principal = await authenticate(request)
        if principal is None:
            return http.error(UNAUTHORIZED, 401)
        if not principal.is_admin:
            return http.error("Ruxsat yo'q", 403)
        try:
            return await handler(request, principal)
        except DBUnavailable:
            return http.error(DB_DOWN, 503)
    return wrapper


# ── Statistika ────────────────────────────────────────────────────────────────

@require_admin
async def handle_admin_stats(request: web.Request, principal) -> web.Response:
    web_users = await db.get_web_users_count()
    alerts = await db.get_web_alerts_count()
    tg_users = await db.get_active_users_count(hours=24 * 30)
    return http.ok(web_users=web_users, alerts=alerts, tg_users=tg_users)


# ── Kurs ──────────────────────────────────────────────────────────────────────

@require_admin
async def handle_admin_rate(request: web.Request, principal) -> web.Response:
    """POST /api/admin/rate  {"currency":"USD","buy":12300,"sell":12500} → {ok}"""
    body = await http.read_json(request) or {}
    currency = str(body.get("currency") or "").upper().strip()
    try:
        buy, sell = float(body.get("buy") or 0), float(body.get("sell") or 0)
    except (TypeError, ValueError):
        return http.error("buy va sell raqam bo'lishi kerak", 400)
    if currency not in ALERT_CURRENCIES or buy <= 0 or sell <= 0:
        return http.error("currency, buy va sell kerak", 400)
    if sell < buy:
        return http.error("Sotish narxi sotib olishdan past bo'lmasligi kerak", 400)
    # Bot /admin paneli bilan bir xil jadval — "Kanalga post qil" shu kursni ishlatadi
    await db.save_bank_rate(currency, buy, sell)
    logger.info("Admin kurs kiritdi: %s (%s)", currency, principal.uid)
    return http.ok()


# ── Broadcast ─────────────────────────────────────────────────────────────────

async def _read_broadcast_request(request: web.Request):
    """(text, lang, media) qaytaradi; media = (bytes, filename, content_type) yoki None."""
    if "multipart" in (request.content_type or ""):
        form = await request.post()
        text = str(form.get("text") or "").strip()
        lang = str(form.get("lang") or "all")
        part = form.get("media")
        media = None
        if part is not None and hasattr(part, "file"):
            media = (part.file.read(), part.filename or "media", part.content_type or "")
        return text, lang, media
    body = await http.read_json(request) or {}
    return str(body.get("text") or "").strip(), str(body.get("lang") or "all"), None


def _fingerprint(text: str, lang: str, media) -> str:
    digest = hashlib.sha256(f"{lang}\0{text}".encode())
    if media:
        digest.update(media[0])
    return digest.hexdigest()


def _recent_job(fingerprint: str) -> Optional[dict]:
    """Admin tugmani ikki marta bossa — yangi broadcast emas, mavjud job qaytadi."""
    entry = _recent.get(fingerprint)
    if not entry or time.time() - entry[1] > DUPLICATE_WINDOW:
        return None
    job = _jobs.get(entry[0])
    return job if job and job["status"] != "failed" else None


def _new_job(total: int) -> dict:
    job_id = uuid.uuid4().hex[:12]
    job = {"job_id": job_id, "status": "queued", "total": total, "sent": 0, "failed": 0,
           "started_at": int(time.time()), "finished_at": None}
    _jobs[job_id] = job
    # Xotira o'smasligi uchun eng eski joblarni o'chiramiz
    for old_id in list(_jobs)[:-50]:
        _jobs.pop(old_id, None)
    return job


def _job_view(job: dict) -> dict:
    return {key: job[key] for key in ("job_id", "status", "total", "sent", "failed", "started_at", "finished_at")}


async def _deliver(send: Callable[[], Awaitable], attempts: int = 3) -> bool:
    """Telegram RetryAfter bo'lsa aytilgan vaqt kutib qayta yuboradi (xato deb sanamaydi)."""
    from aiogram.exceptions import TelegramRetryAfter

    for _ in range(attempts):
        try:
            await send()
            return True
        except TelegramRetryAfter as e:
            await asyncio.sleep(e.retry_after + 1)
        except Exception as e:
            logger.debug("Broadcast xabari yuborilmadi: %s", type(e).__name__)
            return False
    return False


def _media_kind(media) -> str:
    _, filename, content_type = media
    ext = os.path.splitext(filename)[1].lower()
    return "video" if ext in VIDEO_EXTENSIONS or "video" in content_type else "photo"


async def _upload_media(bot, media, caption: Optional[str], chat_id: int):
    """Faylni Telegram ga bir marta yuklab file_id oladi — keyin hammaga file_id bilan yuboriladi."""
    from aiogram.types import BufferedInputFile

    data, filename, _ = media
    kind = _media_kind(media)
    upload = BufferedInputFile(data, filename=filename)
    if kind == "video":
        msg = await bot.send_video(chat_id, video=upload, caption=caption)
        return msg.video.file_id, kind
    msg = await bot.send_photo(chat_id, photo=upload, caption=caption)
    return msg.photo[-1].file_id, kind


def _sender(bot, user_id: int, text: str, file_id: Optional[str], kind: Optional[str]):
    caption = text or None
    if file_id and kind == "video":
        return lambda: bot.send_video(user_id, video=file_id, caption=caption)
    if file_id:
        return lambda: bot.send_photo(user_id, photo=file_id, caption=caption)
    return lambda: bot.send_message(user_id, text)


async def _run_broadcast(bot, job: dict, user_ids: list, text: str, media) -> None:
    job["status"] = "running"
    try:
        file_id = kind = None
        if media:
            upload_chat = config.ADMIN_ID or user_ids[0]
            file_id, kind = await _upload_media(bot, media, text or None, upload_chat)
            media = None  # katta baytlarni xotirada ushlab turmaymiz
        for user_id in user_ids:
            if await _deliver(_sender(bot, user_id, text, file_id, kind)):
                job["sent"] += 1
            else:
                job["failed"] += 1
            await asyncio.sleep(SEND_INTERVAL)
        job["status"] = "done"
    except Exception as e:
        logger.error("Broadcast to'xtadi: %s", type(e).__name__)
        job["status"] = "failed"
    finally:
        job["finished_at"] = int(time.time())
        logger.info("Broadcast %s: %s sent=%s failed=%s", job["job_id"], job["status"], job["sent"], job["failed"])


@require_admin
async def handle_admin_broadcast(request: web.Request, principal) -> web.Response:
    """
    POST /api/admin/broadcast
      JSON:      {"text":"...","lang":"all|uz|ru"}
      Multipart: text=..., lang=..., media=<rasm yoki video>
    Javob 202: {ok, job_id, status, total} — yuborish fonda davom etadi.
    """
    bot = request.app.get(BOT_KEY)
    if bot is None:
        return http.error("Bot sozlanmagan", 503)
    text, lang, media = await _read_broadcast_request(request)
    if not text and not media:
        return http.error("Matn yoki media kerak", 400)
    if media and len(media[0]) > MAX_MEDIA_BYTES:
        return http.error("Media 50 MB dan oshmasligi kerak", 413)

    fingerprint = _fingerprint(text, lang, media)
    existing = _recent_job(fingerprint)
    if existing:
        return http.ok(202, duplicate=True, **_job_view(existing))

    user_ids = await db.get_broadcast_user_ids(lang)
    if not user_ids:
        return http.error("Foydalanuvchilar DB da yo'q — ular botga /start bosgandan keyin saqlanadi", 400)

    job = _new_job(len(user_ids))
    _recent[fingerprint] = (job["job_id"], time.time())
    task = asyncio.create_task(_run_broadcast(bot, job, user_ids, text, media))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    logger.info("Broadcast boshlandi: %s (%s ta, %s)", job["job_id"], len(user_ids), principal.uid)
    return http.ok(202, message=f"Yuborish boshlandi: {len(user_ids)} ta foydalanuvchi", **_job_view(job))


@require_admin
async def handle_admin_broadcast_status(request: web.Request, principal) -> web.Response:
    job = _jobs.get(request.match_info.get("job_id", ""))
    if not job:
        return http.error("Job topilmadi", 404)
    return http.ok(**_job_view(job))


def register_routes(app: web.Application) -> None:
    app.router.add_get("/api/admin/stats", handle_admin_stats)
    app.router.add_post("/api/admin/broadcast", handle_admin_broadcast)
    app.router.add_get(r"/api/admin/broadcast/{job_id}", handle_admin_broadcast_status)
    app.router.add_post("/api/admin/rate", handle_admin_rate)
