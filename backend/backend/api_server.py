"""
Mini App uchun HTTP API — bot bilan BITTA aiohttp ilovada, bitta $PORT da ishlaydi.

Ochiq endpointlar:
  GET /health                 — server holati
  GET /api/rates              — CBU rasmiy kurslari
  GET /api/banks              — bank.uz tijorat banklari (10 daqiqa kesh)
  GET /api/crypto             — asosiy kripto narxlari
  GET /api/crypto/top         — top 250 kripto (CoinGecko, 5 daqiqa kesh)
  GET /api/metals             — oltin/kumush
  GET /api/p2p?type=BUY|SELL  — Binance P2P USDT/UZS (2 daqiqa kesh)
  GET /api/ai/analyze         — AI tahlil (30 daqiqa kesh)
  GET /api/public-config      — sayt sozlamalari (settings_handler)
  GET /api/bank-products      — depozit/kredit mahsulotlari (bank_products)
  POST /api/track             — platformalar statistikasi (analytics)
Auth/user/admin/cron routelari o'z modullarida (register_routes).
"""
import logging
import math
import time
from datetime import datetime, timezone

from aiohttp import web

from backend import (
    admin_analytics,
    admin_handler,
    admin_users,
    analytics,
    audit,
    auth_handler,
    bank_products,
    channel_posts,
    cron_handler,
    data_health,
    settings_handler,
)
from backend import http_utils as http
from backend.ai_handler import handle_ai_analyze
from backend.api_handlers import (
    BankUzHandler,
    BanksDataFile,
    BinanceP2PHandler,
    CBUHandler,
    CryptoHandler,
    CryptoTopHandler,
    MetalsHandler,
)
from backend.app_keys import BOT_KEY
from core import config

logger = logging.getLogger(__name__)

# Broadcast video uchun (Telegram bot API chegarasi 50 MB) + multipart qo'shimchasi.
# JSON endpointlar o'z chegarasini http_utils.read_json da tekshiradi
CLIENT_MAX_SIZE = 52 * 1024 * 1024


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


async def handle_health(request: web.Request) -> web.Response:
    return http.json_response({"status": "ok", "time": _now_iso()})


async def handle_rates(request: web.Request) -> web.Response:
    """CBU rasmiy valyuta kurslari"""
    cbu = await CBUHandler.get_rates()
    if not cbu:
        return http.error("CBU kurslari vaqtincha mavjud emas", 503)
    return http.json_response({"rates": cbu, "updated": _now_iso()})


async def handle_banks(request: web.Request) -> web.Response:
    """bank.uz tijorat banklari — Mini App formatida. Jonli manba ishlamasa Actions JSON fayli."""
    data = await BankUzHandler.get_miniapp_rates()
    if data:
        return http.ok(data=data, source="bank.uz", updated=_now_iso())
    saved = await BanksDataFile.load()
    if saved and saved.get("data"):
        return http.ok(data=saved["data"], source="banks_data.json", updated=saved.get("updated"))
    return http.error("Bank kurslari vaqtincha mavjud emas", 503)


async def handle_crypto(request: web.Request) -> web.Response:
    prices = await CryptoHandler.get_crypto_prices()
    if not prices:
        return http.error("Kripto narxlari vaqtincha mavjud emas", 503)
    return http.json_response({"crypto": prices, "updated": _now_iso()})


async def handle_metals(request: web.Request) -> web.Response:
    prices = await MetalsHandler.get_metals_prices()
    if not prices:
        return http.error("Metallar narxi vaqtincha mavjud emas", 503)
    return http.json_response({"metals": prices, "updated": _now_iso()})


async def handle_p2p(request: web.Request) -> web.Response:
    """GET /api/p2p?type=BUY|SELL → {ok, type, offers, ts}; manba ishlamasa 502."""
    trade_type = (request.query.get("type") or "BUY").upper()
    if trade_type not in BinanceP2PHandler.TRADE_TYPES:
        return http.error("type BUY yoki SELL bo'lishi kerak", 400)
    offers = await BinanceP2PHandler.get_offers(trade_type)
    if not offers:
        return http.error("Binance P2P vaqtincha javob bermayapti", 502)
    return http.ok(type=trade_type, offers=offers, ts=int(time.time()))


def _usd_rate(raw) -> float:
    try:
        value = float(raw)
    except (TypeError, ValueError):
        return 0.0
    return value if math.isfinite(value) and 0 < value < 1_000_000 else 0.0


async def handle_crypto_top(request: web.Request) -> web.Response:
    """Top 250 kripto; ?usd_rate=N bo'lsa har biriga `uzs` qo'shiladi."""
    data = await CryptoTopHandler.get_top()
    if not data:
        return http.error("Kripto ro'yxati vaqtincha mavjud emas", 503)
    usd_rate = _usd_rate(request.query.get("usd_rate"))
    items = [
        {**coin, "uzs": round(coin["price"] * usd_rate, 0)} if usd_rate else dict(coin)
        for coin in data
    ]
    return http.ok(count=len(items), data=items, updated=_now_iso())


def _register_public_routes(app: web.Application) -> None:
    app.router.add_get("/health", handle_health)
    app.router.add_get("/api/rates", handle_rates)
    app.router.add_get("/api/banks", handle_banks)
    app.router.add_get("/api/crypto", handle_crypto)
    app.router.add_get("/api/crypto/top", handle_crypto_top)
    app.router.add_get("/api/metals", handle_metals)
    app.router.add_get("/api/p2p", handle_p2p)
    app.router.add_post("/api/p2p", handle_p2p)
    app.router.add_get("/api/ai/analyze", handle_ai_analyze)


def create_app(bot=None) -> web.Application:
    """
    Barcha API routelari + CORS middleware. Telegram webhook handler'i (bo'lsa)
    telegram_bot/bot.py da shu ilovaning o'ziga qo'shiladi — portni ikki marta band qilmaslik uchun.
    """
    app = web.Application(
        middlewares=[http.make_cors_middleware(config.CORS_ORIGINS)],
        client_max_size=CLIENT_MAX_SIZE,
    )
    app[BOT_KEY] = bot
    _register_public_routes(app)
    for module in (auth_handler, analytics, settings_handler, bank_products, admin_handler,
                   admin_analytics, admin_users, audit, channel_posts, data_health, cron_handler):
        module.register_routes(app)
    return app
