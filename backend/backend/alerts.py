"""
Kurs ogohlantirishlarini tekshirish va Telegram orqali yetkazish (CONTRACT §4).

Ikki joydan chaqiriladi (ikkalasi ham shu funksiyani ishlatadi):
  • ichki scheduler — har 15 daqiqada (server uyg'oq bo'lganda)
  • POST /api/cron/tick — GitHub Actions har ~10 daqiqada
Bir xabar ikki marta ketmasligi uchun alert avval DB da atomik "egallanadi".
"""
import asyncio
import html
import logging
from typing import Dict, Optional, Tuple

from backend.api_handlers import CBUHandler
from core.database import DBUnavailable, db

logger = logging.getLogger(__name__)

_lock = asyncio.Lock()


def is_triggered(alert: dict, rate: Optional[float]) -> bool:
    if not rate:
        return False
    threshold = float(alert["threshold"])
    if alert["direction"] == "above":
        return rate >= threshold
    return rate <= threshold


def format_alert_message(alert: dict, rate: float) -> str:
    word = "dan oshdi" if alert["direction"] == "above" else "dan tushdi"
    currency = html.escape(str(alert["currency"]))
    return (
        f"🔔 <b>Kurs ogohlantirishi</b>\n\n"
        f"{currency} rasmiy kursi (CBU) {alert['threshold']:,.2f} so'm{word}.\n"
        f"Hozirgi kurs: <b>{rate:,.2f}</b> so'm\n\n"
        f"<i>Bu ogohlantirish o'chirildi. Yangisini ilovada qo'yishingiz mumkin.</i>"
    ).replace(",", " ")


async def _send(bot, chat_id: int, text: str) -> str:
    """'sent' | 'gone' (foydalanuvchi botni bloklagan) | 'retry' (vaqtinchalik xato)."""
    from aiogram.exceptions import TelegramBadRequest, TelegramForbiddenError, TelegramRetryAfter

    for _ in range(2):
        try:
            await bot.send_message(chat_id, text, parse_mode="HTML")
            return "sent"
        except TelegramRetryAfter as e:
            await asyncio.sleep(min(e.retry_after + 1, 30))
        except (TelegramForbiddenError, TelegramBadRequest) as e:
            logger.info("Alert yetkazib bo'lmadi (%s) — o'chirildi", type(e).__name__)
            return "gone"
        except Exception as e:
            logger.warning("Alert yuborish xatosi: %s", type(e).__name__)
            return "retry"
    return "retry"


async def _deliver(bot, alert: dict, rate: float) -> bool:
    # Avval egallaymiz: parallel ishlayotgan boshqa tick shu alertni yubormaydi
    if not await db.claim_alert(alert["id"]):
        return False
    outcome = await _send(bot, alert["telegram_id"], format_alert_message(alert, rate))
    if outcome == "retry":
        await db.reactivate_alert(alert["id"])
    return outcome == "sent"


async def check_alerts(bot) -> Tuple[int, int]:
    """(tekshirilgan, yuborilgan) soni. DB yoki bot bo'lmasa (0, 0)."""
    if bot is None or not db.available:
        return 0, 0
    async with _lock:
        try:
            alerts = await db.get_deliverable_alerts()
        except DBUnavailable:
            return 0, 0
        if not alerts:
            return 0, 0
        rates: Dict[str, float] = await CBUHandler.get_flat_rates()
        if not rates:
            logger.warning("Alert tekshiruvi: CBU kurslari yo'q")
            return len(alerts), 0
        sent = 0
        for alert in alerts:
            rate = rates.get(alert["currency"])
            if not is_triggered(alert, rate):
                continue
            try:
                sent += await _deliver(bot, alert, rate)
            except DBUnavailable:
                break
            await asyncio.sleep(0.05)
        if sent:
            logger.info("Alertlar: %s ta tekshirildi, %s ta yuborildi", len(alerts), sent)
        return len(alerts), sent
