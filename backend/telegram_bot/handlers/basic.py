"""
/start va /help — aniq Command filtrlari bilan.

Eski kodda dispatcher'da filtrsiz `@dp.message()` bor edi: u har bir xabarni birinchi
bo'lib ushlab qolgani uchun /banklar router'iga hech qachon yetib bormasdi.
"""
from aiogram import Router
from aiogram.filters import Command, CommandStart
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, Message, WebAppInfo

from core.config import MINI_APP_URL
from telegram_bot.html_text import escape

HELP_TEXT = (
    "ℹ️ <b>Buyruqlar:</b>\n"
    "/start — Botni boshlash\n"
    "/banklar — Bank kurslari taqqoslash\n"
    "/help — Yordam"
)


def _app_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="📊 BankNews App", web_app=WebAppInfo(url=MINI_APP_URL)),
    ]])


async def cmd_start(message: Message):
    name = escape(message.from_user.first_name if message.from_user else "")
    await message.answer(
        f"👋 Salom, <b>{name}</b>!\n\n"
        "💱 <b>BankNews Bot</b> — O'zbekiston valyuta kurslari, bank taqqoslamalari "
        "va kripto narxlari haqida real vaqtda ma'lumot beradi.\n\n"
        "📲 App ni ochish uchun pastdagi tugmani bosing:",
        reply_markup=_app_keyboard(),
    )


async def cmd_help(message: Message):
    await message.answer(HELP_TEXT)


def create_router() -> Router:
    router = Router(name="basic")
    router.message.register(cmd_start, CommandStart())
    router.message.register(cmd_help, Command("help"))
    return router
