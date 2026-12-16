"""
POST /api/cron/tick — GitHub Actions (cron-tick.yml) har ~10 daqiqada chaqiradi.

Vazifasi:
  1) kurs ogohlantirishlarini tekshirib, Telegram orqali yuborish;
  2) vaqti o'tib ketgan avto-postlarni va admin rejalashtirgan kanal postlarini yuborish;
  3) analytics_daily dagi 400 kundan eski yozuvlarni o'chirish;
  4) Render free tier'ni uyg'oq ushlab turish (so'rovning o'zi yetarli).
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
from core.database import DBUnavailable, db

logger = logging.getLogger(__name__)

ANALYTICS_KEEP_DAYS = 400
_background: set = set()


def _secret_ok(request: web.Request) -> bool:
    provided = request.headers.get("X-Cron-Secret", "")
    return hmac.compare_digest(provided.encode(), config.CRON_SECRET.encode())


async def _run_due_posts(bot):
    from backend.channel_posts import deliver_due_posts
    from core.scheduler_manager import scheduler
    from core.settings import settings

    try:
        # Avto-post vaqtlari va kanal admin panelda o'zgargan bo'lishi mumkin
        await settings.refresh()
        posted = await scheduler.run_due_posts()
        if posted:
            logger.info("Cron tick: kechikkan postlar yuborildi: %s", ", ".join(posted))
        scheduled = await deliver_due_posts(bot, scheduler.channels())
        if scheduled:
            logger.info("Cron tick: rejalashtirilgan postlar yuborildi: %s ta", scheduled)
    except Exception:
        logger.exception("Cron tick: postlarda xato")


async def _cleanup_analytics():
    # analytics_daily 400 kundan eskisi o'chiriladi (CONTRACT §2); PK (day, ...) bo'yicha — arzon so'rov
    try:
        await db.cleanup_analytics(ANALYTICS_KEEP_DAYS)
    except DBUnavailable:
        pass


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
        _start_background(_run_due_posts(bot))
    if db.available:
        _start_background(_cleanup_analytics())
    return http.ok(checked=checked, sent=sent, db=db.available, bot=bot is not None)


def register_routes(app: web.Application) -> None:
    app.router.add_post("/api/cron/tick", handle_cron_tick)
