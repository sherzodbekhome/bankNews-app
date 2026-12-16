"""
Admin API (CONTRACT §3 Admin) — is_admin server tomonida hisoblanadi.

GET  /api/admin/stats                  — statistika
POST /api/admin/broadcast              — Telegram broadcast (fon vazifasi, 202 + job_id)
GET  /api/admin/broadcast/{job_id}     — broadcast holati (xotirada bo'lmasa — DB dan)
GET  /api/admin/broadcasts?page=       — broadcast tarixi (broadcasts jadvali)
GET  /api/admin/broadcast-audience     — ?lang= bo'yicha nechta odamga yetadi (bloklanganlarsiz)
POST /api/admin/rate                   — bank kursini qo'lda kiritish (bot /admin bilan bir jadval)
GET  /api/admin/rates                  — qo'lda kiritilgan kurslar
"""
import asyncio
import hashlib
import logging
import os
import time
import uuid
from datetime import datetime, timezone
from typing import Awaitable, Callable, Optional, Tuple

from aiohttp import web

from backend import audit
from backend import http_utils as http
from backend.admin_auth import page_number, require_admin  # noqa: F401 (eski import yo'li)
from backend.app_keys import BOT_KEY
from backend.auth_handler import ALERT_CURRENCIES
from backend.channel_posts import MAX_CAPTION, MAX_TEXT, is_html_error, telegram_length
from core import config
from core.database import DBUnavailable, db

logger = logging.getLogger(__name__)

# Telegram bot API orqali yuklash chegarasi 50 MB
MAX_MEDIA_BYTES = 50 * 1024 * 1024
VIDEO_EXTENSIONS = (".mp4", ".mov", ".avi", ".mkv", ".webm")
SEND_INTERVAL = 0.05          # ~20 xabar/sek — Telegram chegarasi (30/sek) dan past
DUPLICATE_WINDOW = 120        # shu vaqt ichida aynan bir xil broadcast qayta yuborilmaydi
PROGRESS_EVERY = 200          # har shuncha xabardan keyin DB dagi progress yangilanadi
BROADCAST_LANGS = ("all", "uz", "ru", "en")
HISTORY_PAGE_SIZE = 20

_jobs: dict = {}              # job_id -> holat
_recent: dict = {}            # fingerprint -> (job_id, vaqt)
_tasks: set = set()           # fon vazifalariga havola (GC yo'q qilmasin)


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
    await audit.record(principal, "rate.set", currency, {"buy": buy, "sell": sell})
    logger.info("Admin kurs kiritdi: %s (%s)", currency, principal.uid)
    return http.ok()


@require_admin
async def handle_admin_rates(request: web.Request, principal) -> web.Response:
    """GET /api/admin/rates → {ok, items:[{currency, buy, sell, updated_at}]}"""
    rows = await db.fetch("SELECT currency, buy, sell, updated_at FROM bank_rates ORDER BY currency")
    return http.ok(items=[dict(r) for r in rows])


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


class HtmlRejected(Exception):
    """Telegram broadcast matnidagi HTML ni rad etdi — qolganlarga oddiy matn sifatida yuboriladi."""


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
            if is_html_error(e):
                raise HtmlRejected() from e
            logger.debug("Broadcast xabari yuborilmadi: %s", type(e).__name__)
            return False
    return False


def _media_kind(media) -> str:
    _, filename, content_type = media
    ext = os.path.splitext(filename)[1].lower()
    return "video" if ext in VIDEO_EXTENSIONS or "video" in content_type else "photo"


async def _upload_media(bot, media, caption: Optional[str], chat_id: int, parse_mode: Optional[str] = "HTML"):
    """Faylni Telegram ga bir marta yuklab file_id oladi — keyin hammaga file_id bilan yuboriladi."""
    from aiogram.types import BufferedInputFile

    data, filename, _ = media
    kind = _media_kind(media)
    upload = BufferedInputFile(data, filename=filename)
    if kind == "video":
        msg = await bot.send_video(chat_id, video=upload, caption=caption, parse_mode=parse_mode)
        return msg.video.file_id, kind
    msg = await bot.send_photo(chat_id, photo=upload, caption=caption, parse_mode=parse_mode)
    return msg.photo[-1].file_id, kind


def _sender(bot, user_id: int, text: str, file_id: Optional[str], kind: Optional[str],
            parse_mode: Optional[str] = "HTML"):
    # Bot standarti HTML (bot.py DefaultBotProperties): <b>, <i>, <a> ishlaydi; HTML xato bo'lsa
    # _run_broadcast parse_mode=None (oddiy matn) bilan davom etadi
    caption = text or None
    if file_id and kind == "video":
        return lambda: bot.send_video(user_id, video=file_id, caption=caption, parse_mode=parse_mode)
    if file_id:
        return lambda: bot.send_photo(user_id, photo=file_id, caption=caption, parse_mode=parse_mode)
    return lambda: bot.send_message(user_id, text, parse_mode=parse_mode)


async def _upload_with_fallback(bot, media, text: str, chat_id: int) -> tuple:
    """(file_id, kind, parse_mode): izoh HTML sifatida o'tmasa — oddiy matn bilan qayta yuklanadi."""
    try:
        return (*await _upload_media(bot, media, text or None, chat_id, "HTML"), "HTML")
    except Exception as e:
        if not is_html_error(e):
            raise
    logger.info("Broadcast izohidagi HTML rad etildi — oddiy matn bilan yuboriladi")
    return (*await _upload_media(bot, media, text or None, chat_id, None), None)


async def _send_one(bot, user_id: int, text: str, file_id, kind, parse_mode: Optional[str]) -> Tuple[bool, Optional[str]]:
    """(yetkazildimi, keyingilar uchun parse_mode). HTML rad etilsa shu odamga oddiy matn qayta yuboriladi."""
    try:
        return await _deliver(_sender(bot, user_id, text, file_id, kind, parse_mode)), parse_mode
    except HtmlRejected:
        # Masalan "kurs < 13 000" — bitta "<" tufayli hamma xabar yiqilmasin
        logger.info("Broadcast matnidagi HTML rad etildi — oddiy matn bilan davom etiladi")
        return await _deliver(_sender(bot, user_id, text, file_id, kind, None)), None


async def _run_broadcast(bot, job: dict, user_ids: list, text: str, media) -> None:
    job["status"] = "running"
    await _save_progress(job)
    try:
        file_id = kind = None
        parse_mode: Optional[str] = "HTML"
        if media:
            upload_chat = config.ADMIN_ID or user_ids[0]
            file_id, kind, parse_mode = await _upload_with_fallback(bot, media, text, upload_chat)
            media = None  # katta baytlarni xotirada ushlab turmaymiz
        for index, user_id in enumerate(user_ids, 1):
            delivered, parse_mode = await _send_one(bot, user_id, text, file_id, kind, parse_mode)
            if delivered:
                job["sent"] += 1
            else:
                job["failed"] += 1
            if index % PROGRESS_EVERY == 0:
                await _save_progress(job)
            await asyncio.sleep(SEND_INTERVAL)
        job["status"] = "done"
    except Exception as e:
        logger.error("Broadcast to'xtadi: %s", type(e).__name__)
        job["status"] = "failed"
    finally:
        job["finished_at"] = int(time.time())
        await _save_progress(job)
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
    # Telegram chegarasi: xabar 4096, rasm/video izohi 1024 (UTF-16). Oshsa HAR BIR xabar rad etilardi
    limit = MAX_CAPTION if media else MAX_TEXT
    if text and telegram_length(text) > limit:
        return http.error(f"Matn {limit} belgidan oshmasligi kerak", 400)
    if lang not in BROADCAST_LANGS:
        return http.error("lang all, uz yoki ru bo'lishi kerak", 400)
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
    await _save_new_broadcast(job, text, lang, bool(media), principal.display)
    await audit.record(principal, "broadcast.create", job["job_id"],
                       {"lang": lang, "total": job["total"], "has_media": bool(media), "text": text[:200]})
    task = asyncio.create_task(_run_broadcast(bot, job, user_ids, text, media))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    logger.info("Broadcast boshlandi: %s (%s ta, %s)", job["job_id"], len(user_ids), principal.uid)
    return http.ok(202, message=f"Yuborish boshlandi: {len(user_ids)} ta foydalanuvchi", **_job_view(job))


@require_admin
async def handle_admin_broadcast_status(request: web.Request, principal) -> web.Response:
    job_id = request.match_info.get("job_id", "")
    job = _jobs.get(job_id)
    if job:
        return http.ok(**_job_view(job))
    # Server qayta ishga tushgan bo'lsa xotirada yo'q — tarixdan
    row = await db.fetchrow("SELECT * FROM broadcasts WHERE id=$1", job_id[:64])
    if row is None:
        return http.error("Job topilmadi", 404)
    return http.ok(**_db_job_view(row))


# ── Broadcast tarixi (broadcasts jadvali) ─────────────────────────────────────

def _epoch(value: Optional[datetime]) -> Optional[int]:
    return int(value.timestamp()) if value else None


def _db_job_view(row) -> dict:
    return {"job_id": row["id"], "status": row["status"], "total": row["total"], "sent": row["sent"],
            "failed": row["failed"], "started_at": _epoch(row["created_at"]),
            "finished_at": _epoch(row["finished_at"])}


async def _save_new_broadcast(job: dict, text: str, lang: str, has_media: bool, created_by: str) -> None:
    try:
        await db.execute(
            """INSERT INTO broadcasts(id, text, lang, has_media, status, total, sent, failed, created_by)
               VALUES($1,$2,$3,$4,$5,$6,0,0,$7)""",
            job["job_id"], text, lang, has_media, job["status"], job["total"], created_by[:120],
        )
    except DBUnavailable:
        logger.warning("Broadcast tarixga yozilmadi: %s", job["job_id"])


async def _save_progress(job: dict) -> None:
    """Fon vazifasidan chaqiriladi — DB xatosi yuborishni to'xtatmasligi kerak."""
    finished = datetime.fromtimestamp(job["finished_at"], timezone.utc) if job["finished_at"] else None
    try:
        await db.execute(
            "UPDATE broadcasts SET status=$2, sent=$3, failed=$4, finished_at=$5 WHERE id=$1",
            job["job_id"], job["status"], job["sent"], job["failed"], finished,
        )
    except DBUnavailable:
        logger.warning("Broadcast progressi saqlanmadi: %s", job["job_id"])


async def mark_interrupted_broadcasts() -> None:
    """Server qayta ishga tushganda yarim qolgan broadcast "running" bo'lib qolib ketmasin."""
    if db.available:
        await db.execute(
            "UPDATE broadcasts SET status='interrupted', finished_at=NOW() WHERE status IN ('queued','running')"
        )


def _history_item(row) -> dict:
    item = {key: row[key] for key in ("id", "text", "lang", "has_media", "status", "total", "sent", "failed",
                                      "created_by", "created_at", "finished_at")}
    live = _jobs.get(row["id"])
    if live:
        # Ishlayotgan job: xotiradagi progress DB dagidan yangiroq
        item.update(status=live["status"], sent=live["sent"], failed=live["failed"])
    return item


@require_admin
async def handle_admin_broadcasts(request: web.Request, principal) -> web.Response:
    page = page_number(request)
    rows = await db.fetch(
        "SELECT * FROM broadcasts ORDER BY created_at DESC LIMIT $1 OFFSET $2",
        HISTORY_PAGE_SIZE, (page - 1) * HISTORY_PAGE_SIZE,
    )
    total = await db.fetchval("SELECT COUNT(*) FROM broadcasts")
    return http.ok(items=[_history_item(r) for r in rows], page=page, page_size=HISTORY_PAGE_SIZE, total=total)


@require_admin
async def handle_admin_broadcast_audience(request: web.Request, principal) -> web.Response:
    lang = request.query.get("lang") or "all"
    if lang not in BROADCAST_LANGS:
        return http.error("lang all, uz yoki ru bo'lishi kerak", 400)
    return http.ok(count=await db.count_broadcast_users(lang))


def register_routes(app: web.Application) -> None:
    app.router.add_get("/api/admin/stats", handle_admin_stats)
    app.router.add_post("/api/admin/broadcast", handle_admin_broadcast)
    app.router.add_get(r"/api/admin/broadcast/{job_id}", handle_admin_broadcast_status)
    app.router.add_get("/api/admin/broadcasts", handle_admin_broadcasts)
    app.router.add_get("/api/admin/broadcast-audience", handle_admin_broadcast_audience)
    app.router.add_post("/api/admin/rate", handle_admin_rate)
    app.router.add_get("/api/admin/rates", handle_admin_rates)
