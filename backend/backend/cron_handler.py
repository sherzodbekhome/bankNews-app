"""
POST /api/cron/tick — GitHub Actions (cron-tick.yml) har ~10 daqiqada chaqiradi.

Vazifasi:
  1) kurs ogohlantirishlarini tekshirib, Telegram orqali yuborish;
  2) vaqti o'tib ketgan kanal postlarini yuborish (server uxlab qolgan bo'lsa);
  3) Render free tier'ni uyg'oq ushlab turish (so'rovning o'zi yetarli).
Himoya: X-Cron-Secret sarlavhasi == env CRON_SECRET. CRON_SECRET bo'sh bo'lsa endpoint 404.
"""
import asyncio
import hmac
import logging

from aiohttp import web

from backend import http_utils as http
from backend.alerts import check_alerts
from backend.app_keys import BOT_KEY
from core import config
from core.database import db

logger = logging.getLogger(__name__)

_background: set = set()


def _secret_ok(request: web.Request) -> bool:
    provided = request.headers.get("X-Cron-Secret", "")
    return hmac.compare_digest(provided.encode(), config.CRON_SECRET.encode())


async def _run_due_posts():
    from core.scheduler_manager import scheduler

    try:
        posted = await scheduler.run_due_posts()
        if posted:
            logger.info("Cron tick: kechikkan postlar yuborildi: %s", ", ".join(posted))
    except Exception:
        logger.exception("Cron tick: postlarda xato")


def _start_background(coro) -> None:
    # Post tayyorlash (AI bilan) uzoq davom etishi mumkin — Actions javobni kutib qolmasin
    task = asyncio.create_task(coro)
    _background.add(task)
    task.add_done_callback(_background.discard)


async def handle_cron_tick(request: web.Request) -> web.Response:
    if not config.CRON_SECRET:
        return http.error("Topilmadi", 404)
    if not _secret_ok(request):
        return http.error("Ruxsat yo'q", 403)
    bot = request.app.get(BOT_KEY)
    checked, sent = await check_alerts(bot)
    if bot is not None:
        _start_background(_run_due_posts())
    return http.ok(checked=checked, sent=sent, db=db.available, bot=bot is not None)


def register_routes(app: web.Application) -> None:
    app.router.add_post("/api/cron/tick", handle_cron_tick)
