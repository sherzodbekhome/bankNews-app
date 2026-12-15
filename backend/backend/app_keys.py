"""aiohttp ilova kalitlari — handlerlar umumiy obyektlarni (bot) shu orqali oladi."""
from aiohttp import web

# aiogram Bot obyekti yoki None (BOT_TOKEN yo'q bo'lsa — API ishlaydi, bot o'chiq)
BOT_KEY = web.AppKey("bot", object)
