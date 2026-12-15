"""
/banklar — bank kurslari taqqoslash handler.
Ma'lumot BankUzHandler keshidan (10 daqiqa): har tugma bosilganda bank.uz chaqirilmaydi.
"""
import logging

from aiogram import F, Router
from aiogram.exceptions import TelegramBadRequest
from aiogram.filters import Command
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message

from backend.api_handlers import BankUzHandler
from backend.bankuz_parser import merge_sides
from telegram_bot.bank_comparison_formatter import SORT_DESCRIPTIONS, BankComparisonFormatter

logger = logging.getLogger(__name__)
_fmt = BankComparisonFormatter()

CURRENCIES = (("🇺🇸 USD", "USD"), ("🇪🇺 EUR", "EUR"), ("🇷🇺 RUB", "RUB"))
SORTS = (("⬆️ Sotib olish", "buy"), ("⬇️ Sotish", "sell"), ("📊 Spread", "spread"))
NO_DATA = "❌ Bank.uz dan ma'lumot olinmadi. Keyinroq urinib ko'ring."


def _kb(currency: str, sort_by: str) -> InlineKeyboardMarkup:
    currency_row = [
        InlineKeyboardButton(text=f"{'✅ ' if ccy == currency else ''}{label}", callback_data=f"bk:{ccy}:{sort_by}")
        for label, ccy in CURRENCIES
    ]
    sort_row = [
        InlineKeyboardButton(text=f"{'✅ ' if srt == sort_by else ''}{label}", callback_data=f"bk:{currency}:{srt}")
        for label, srt in SORTS
    ]
    refresh = [InlineKeyboardButton(text="🔄 Yangilash", callback_data=f"bk:{currency}:{sort_by}")]
    return InlineKeyboardMarkup(inline_keyboard=[currency_row, sort_row, refresh])


def parse_callback(data: str):
    """'bk:USD:buy' → ('USD', 'buy'); noto'g'ri bo'lsa None (soxta callback_data dan himoya)."""
    parts = (data or "").split(":")
    if len(parts) != 3:
        return None
    _, currency, sort_by = parts
    if currency not in {c for _, c in CURRENCIES} or sort_by not in SORT_DESCRIPTIONS:
        return None
    return currency, sort_by


async def _build_text(currency: str, sort_by: str) -> str:
    parsed = await BankUzHandler.get_parsed() or {}
    sides = parsed.get(currency)
    if not sides:
        return NO_DATA
    banks = merge_sides(sides["buy"], sides["sell"])
    if not banks:
        return NO_DATA
    return _fmt.format_comparison_table(banks, currency=currency, sort_by=sort_by)


async def cmd_banklar(message: Message):
    currency, sort_by = "USD", "buy"
    msg = await message.answer("⏳ Ma'lumotlar yuklanmoqda...")
    text = await _build_text(currency, sort_by)
    await msg.edit_text(text, parse_mode="HTML", reply_markup=_kb(currency, sort_by))


async def cb_banklar(call: CallbackQuery):
    parsed = parse_callback(call.data)
    if not parsed:
        await call.answer()
        return
    currency, sort_by = parsed
    await call.answer("⏳")
    text = await _build_text(currency, sort_by)
    try:
        await call.message.edit_text(text, parse_mode="HTML", reply_markup=_kb(currency, sort_by))
    except TelegramBadRequest:
        pass  # "message is not modified" — matn o'zgarmagan


def create_router() -> Router:
    """Har chaqiruvda yangi Router — dispatcher (yoki test) uni bemalol qayta ulay oladi."""
    router = Router(name="bank_comparison")
    router.message.register(cmd_banklar, Command("banklar"))
    router.callback_query.register(cb_banklar, F.data.startswith("bk:"))
    return router
