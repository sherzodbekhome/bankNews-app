"""
Aiogram middleware — foydalanuvchi tracking, xatolar logi, rate limiting.

Middleware'lar dp.message / dp.callback_query ga ulanadi, shuning uchun `event` —
Message yoki CallbackQuery (Update emas). Foydalanuvchi har doim `event.from_user`.
Eski kod `event.message.from_user` ni o'qirdi: xabarlarda user None bo'lardi,
callback'larda esa botning o'zi yozilardi — natijada broadcast ro'yxati bo'sh qolardi.
"""
import logging
from typing import Any, Callable, Dict, Optional, Tuple

from aiogram import BaseMiddleware
from aiogram.types import CallbackQuery, Message

from core.database import db
from core.redis_manager import redis_mgr

logger = logging.getLogger(__name__)

MESSAGE_LIMIT = (20, 60)     # 60 sekundda 20 ta xabar
CALLBACK_LIMIT = (15, 30)    # 30 sekundda 15 ta tugma bosish (/banklar bank.uz ni qiynamasin)


def describe_event(event) -> Tuple[Optional[str], Optional[str]]:
    """(command, action) — log uchun qisqa tavsif."""
    if isinstance(event, Message) and event.text:
        text = event.text
        if text.startswith("/"):
            command = text.split()[0].lstrip("/").split("@")[0]
            return command, f"Command: {command}"
        return None, f"Text: {text[:50]}"
    if isinstance(event, CallbackQuery):
        return None, f"Button: {(event.data or '')[:50]}"
    return None, None


class UserTrackingMiddleware(BaseMiddleware):
    """Har bir xabar/tugmada foydalanuvchini DB ga saqlash va harakatni log qilish."""

    async def __call__(self, handler: Callable, event: Any, data: Dict[str, Any]) -> Any:
        user = getattr(event, "from_user", None)
        if user and not user.is_bot:
            try:
                await db.add_or_update_user(
                    user_id=user.id,
                    username=user.username,
                    first_name=user.first_name,
                    language_code=user.language_code or "uz",
                )
                command, action = describe_event(event)
                if action:
                    await db.log_user_action(user_id=user.id, command=command, action=action)
            except Exception as e:
                logger.error("UserTracking xatosi: %s", type(e).__name__)
        return await handler(event, data)


class ErrorLoggingMiddleware(BaseMiddleware):
    """Handler xatolarini DB ga yozish."""

    async def __call__(self, handler: Callable, event: Any, data: Dict[str, Any]) -> Any:
        try:
            return await handler(event, data)
        except Exception as e:
            user = getattr(event, "from_user", None)
            component = f"Handler (User: {user.id})" if user else "Handler"
            await db.log_error(type(e).__name__, str(e), component, "error")
            logger.error("Handler xatosi: %s", type(e).__name__)
            raise


class RateLimitMiddleware(BaseMiddleware):
    """Redis bo'lsa distributed, bo'lmasa in-memory rate limit."""

    def __init__(self, limit: int, window: int, prefix: str):
        self.limit = limit
        self.window = window
        self.prefix = prefix

    async def __call__(self, handler: Callable, event: Any, data: Dict[str, Any]) -> Any:
        user = getattr(event, "from_user", None)
        if not user:
            return await handler(event, data)
        allowed = await redis_mgr.check_rate_limit(f"{self.prefix}:{user.id}", self.limit, self.window)
        if allowed:
            return await handler(event, data)
        logger.info("Rate limit: user %s (%s)", user.id, self.prefix)
        notice = "⏳ Iltimos, biroz kuting. Juda ko'p so'rov yubordingiz."
        if isinstance(event, CallbackQuery):
            await event.answer(notice, show_alert=False)
        elif isinstance(event, Message):
            await event.answer(notice)
        return None


def setup_middlewares(dp):
    """Barcha middleware'larni ro'yxatdan o'tkazish (bot ishga tushishidan oldin)."""
    # outer — filtrlardan OLDIN ishlaydi: handler topilmagan oddiy xabar yozgan user ham saqlanadi,
    # spam esa filtr/handlergacha yetmay to'xtaydi
    for observer in (dp.message, dp.callback_query):
        observer.outer_middleware(UserTrackingMiddleware())
        observer.middleware(ErrorLoggingMiddleware())
    dp.message.outer_middleware(RateLimitMiddleware(*MESSAGE_LIMIT, prefix="msg"))
    dp.callback_query.outer_middleware(RateLimitMiddleware(*CALLBACK_LIMIT, prefix="cb"))
    logger.info("Middleware'lar sozlandi")
