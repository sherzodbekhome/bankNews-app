"""
BankNews — asosiy kirish nuqtasi (Render: `python -m telegram_bot.bot`, cwd = backend/).

Bitta aiohttp ilova, bitta $PORT:
  • /api/... va /health — Mini App API (backend/api_server.py)
  • /webhook            — Telegram webhook (WEBHOOK_URL bo'lsa), secret_token bilan himoyalangan
WEBHOOK_URL bo'lmasa — lokal polling rejimi. BOT_TOKEN bo'lmasa yoki noto'g'ri bo'lsa —
bot o'chiriladi, API esa ishlashda davom etadi.

Ishga tushirish:
    cd backend
    python -m telegram_bot.bot
"""
import asyncio
import hashlib
import logging
import os
import signal
import sys
from typing import Optional

# ── Path sozlash ─────────────────────────────────────────────────────────────
_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

from core import config  # noqa: E402

# ── Logging ───────────────────────────────────────────────────────────────────
_handlers = [logging.StreamHandler()]
if config.LOG_FILE:
    _handlers.append(logging.FileHandler(config.LOG_FILE, encoding="utf-8"))
logging.basicConfig(level=getattr(logging, config.LOG_LEVEL, logging.INFO),
                    format=config.LOG_FORMAT, handlers=_handlers)
logger = logging.getLogger("banknews")

from aiogram import Bot, Dispatcher  # noqa: E402
from aiogram.client.default import DefaultBotProperties  # noqa: E402
from aiogram.enums import ParseMode  # noqa: E402
from aiogram.exceptions import TelegramUnauthorizedError  # noqa: E402
from aiogram.fsm.storage.memory import MemoryStorage  # noqa: E402
from aiogram.types import BotCommand, MenuButtonWebApp, WebAppInfo  # noqa: E402
from aiogram.utils.token import TokenValidationError  # noqa: E402
from aiohttp import web  # noqa: E402

from backend.api_server import create_app  # noqa: E402
from core.database import DBUnavailable, db  # noqa: E402
from core.redis_manager import redis_mgr  # noqa: E402
from core.scheduler_manager import scheduler  # noqa: E402
from core.settings import settings  # noqa: E402
from telegram_bot.admin_panel import register_admin_handlers  # noqa: E402
from telegram_bot.handlers import create_bank_comparison_router, create_basic_router  # noqa: E402
from telegram_bot.middleware import setup_middlewares  # noqa: E402

BOT_COMMANDS = [
    BotCommand(command="start", description="Botni boshlash"),
    BotCommand(command="banklar", description="Bank kurslari taqqoslash"),
    BotCommand(command="help", description="Yordam"),
]


# ── Bot va dispatcher ─────────────────────────────────────────────────────────

def init_sentry() -> None:
    """Sentry faqat DSN berilganda yoqiladi: admin panel sozlamasi (sentry_dsn) → env SENTRY_DSN."""
    dsn = settings.get("sentry_dsn")
    if not dsn:
        return
    try:
        import sentry_sdk

        sentry_sdk.init(dsn=dsn, traces_sample_rate=0.0, send_default_pii=False)
        logger.info("Sentry yoqildi")
    except Exception as e:
        logger.warning("Sentry ishga tushmadi: %s", type(e).__name__)


async def create_bot() -> Optional[Bot]:
    """Token bo'lmasa yoki Telegram uni rad etsa — None (API botsiz ishlaydi)."""
    if not config.BOT_TOKEN:
        logger.warning("BOT_TOKEN yo'q — bot o'chiq, faqat API ishlaydi")
        return None
    try:
        bot = Bot(token=config.BOT_TOKEN, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    except TokenValidationError:
        logger.error("BOT_TOKEN formati noto'g'ri — bot o'chiq, faqat API ishlaydi")
        return None
    try:
        me = await asyncio.wait_for(bot.get_me(), timeout=15)
        logger.info("Bot: @%s", me.username)
    except TelegramUnauthorizedError:
        logger.error("Telegram BOT_TOKEN ni rad etdi — bot o'chiq, faqat API ishlaydi")
        await bot.session.close()
        return None
    except Exception as e:
        # Tarmoq vaqtincha ishlamasa ham botni o'chirmaymiz — keyin o'zi tiklanadi
        logger.warning("get_me tekshiruvi o'tmadi (%s) — bot baribir yoqiladi", type(e).__name__)
    return bot


def build_dispatcher(bot: Bot) -> Dispatcher:
    dp = Dispatcher(storage=MemoryStorage())
    setup_middlewares(dp)
    register_admin_handlers(dp, bot, config.ADMIN_ID, config.CHANNELS)
    # Aniq Command filtrlari — catch-all handler yo'q, shuning uchun /banklar ham ishlaydi
    dp.include_router(create_basic_router())
    dp.include_router(create_bank_comparison_router())
    return dp


async def setup_bot_profile(bot: Bot) -> None:
    try:
        await bot.set_my_commands(BOT_COMMANDS)
        await bot.set_chat_menu_button(
            menu_button=MenuButtonWebApp(text="📊 BankNews", web_app=WebAppInfo(url=config.MINI_APP_URL))
        )
    except Exception as e:
        logger.warning("Bot komandalari/menyu o'rnatilmadi: %s", type(e).__name__)


# ── Webhook / polling ─────────────────────────────────────────────────────────

def webhook_target() -> str:
    """
    URL ga secret'ning qisqa hash'i qo'shiladi (?v=...): Telegram getWebhookInfo secret'ni
    ko'rsatmaydi, shuning uchun secret o'zgarsa URL ham o'zgaradi va webhook qayta o'rnatiladi.
    """
    fingerprint = hashlib.sha256(config.WEBHOOK_SECRET.encode()).hexdigest()[:10]
    return f"{config.WEBHOOK_URL.rstrip('/')}{config.WEBHOOK_PATH}?v={fingerprint}"


async def ensure_webhook(bot: Bot, dp: Dispatcher) -> None:
    """Faqat URL yoki update turlari o'zgargan bo'lsa set_webhook; kutayotgan update'lar o'chirilmaydi."""
    target = webhook_target()
    allowed = dp.resolve_used_update_types()
    try:
        info = await bot.get_webhook_info()
        if info.url == target and set(info.allowed_updates or []) == set(allowed):
            logger.info("Webhook allaqachon o'rnatilgan (kutayotgan update: %s)", info.pending_update_count)
            return
        await bot.set_webhook(
            target, secret_token=config.WEBHOOK_SECRET,
            allowed_updates=allowed, drop_pending_updates=False,
        )
        logger.info("Webhook o'rnatildi: %s%s", config.WEBHOOK_URL.rstrip("/"), config.WEBHOOK_PATH)
    except Exception as e:
        logger.error("Webhook o'rnatishda xato: %s", type(e).__name__)


async def run_polling(bot: Bot, dp: Dispatcher) -> None:
    try:
        await bot.delete_webhook(drop_pending_updates=False)
        logger.info("Polling rejimi")
        await dp.start_polling(bot, handle_signals=False, close_bot_session=False,
                               allowed_updates=dp.resolve_used_update_types())
    except asyncio.CancelledError:
        raise
    except Exception as e:
        logger.error("Polling to'xtadi: %s — API ishlashda davom etadi", type(e).__name__)


def register_webhook_handler(app: web.Application, bot: Bot, dp: Dispatcher) -> None:
    from aiogram.webhook.aiohttp_server import SimpleRequestHandler

    # secret_token: X-Telegram-Bot-Api-Secret-Token sarlavhasi mos kelmasa 401 — soxta update'lar o'tmaydi
    SimpleRequestHandler(dispatcher=dp, bot=bot, secret_token=config.WEBHOOK_SECRET).register(
        app, path=config.WEBHOOK_PATH
    )


# ── Servislar ─────────────────────────────────────────────────────────────────

async def start_background_services(bot: Optional[Bot]) -> None:
    # Kanal(lar) har tickda admin panel sozlamasidan (channel_id) olinadi; bu ro'yxat — zaxira
    scheduler.init(bot, config.CHANNELS if bot else [])
    scheduler.start()
    if bot:
        await setup_bot_profile(bot)


async def stop_services(bot: Optional[Bot]) -> None:
    scheduler.stop()
    await db.close()
    await redis_mgr.close()
    if bot:
        await bot.session.close()


async def wait_for_stop() -> None:
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop.set)
        except (NotImplementedError, RuntimeError):
            pass  # Windows: Ctrl+C KeyboardInterrupt orqali to'xtatadi
    await stop.wait()


async def prepare_data() -> None:
    """
    DB ulangandan keyin bir martalik ishlar: sozlamalarni o'qish (Sentry DSN ham shu yerda),
    bank mahsulotlarini boshlang'ich to'ldirish, restart sababli uzilgan broadcastlarni belgilash.
    """
    from backend.admin_handler import mark_interrupted_broadcasts
    from backend.bank_products import seed_if_empty

    await settings.refresh(force=True)
    for task in (seed_if_empty, mark_interrupted_broadcasts):
        try:
            await task()
        except DBUnavailable:
            logger.warning("Boshlang'ich ish bajarilmadi (DB yo'q): %s", task.__name__)


async def main() -> None:
    # DB port ochilishidan OLDIN: Render uyg'otgan birinchi so'rov 503 olmasin
    await db.connect(config.DATABASE_URL)
    await prepare_data()
    init_sentry()
    bot = await create_bot()
    dp = build_dispatcher(bot) if bot else None
    use_webhook = bool(bot and config.WEBHOOK_URL)
    await redis_mgr.connect(config.REDIS_URL)

    app = create_app(bot=bot)
    if use_webhook:
        register_webhook_handler(app, bot, dp)
    runner = web.AppRunner(app)
    await runner.setup()
    port = int(os.environ.get("PORT", "8080"))
    # BIND_HOST (HOST emas): ba'zi platformalar HOST ga hostname yozadi va bind buziladi
    host = os.environ.get("BIND_HOST", "0.0.0.0")
    await web.TCPSite(runner, host, port).start()  # yagona site — port bir marta band qilinadi
    logger.info("Server ishlamoqda: http://%s:%s (%s)", host, port,
                "webhook" if use_webhook else ("polling" if bot else "faqat API"))

    polling_task = None
    try:
        await start_background_services(bot)
        if use_webhook:
            await ensure_webhook(bot, dp)
        elif bot:
            polling_task = asyncio.create_task(run_polling(bot, dp))
        await wait_for_stop()
    finally:
        if polling_task:
            polling_task.cancel()
        await stop_services(bot)
        await runner.cleanup()
        logger.info("Server to'xtadi")


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
