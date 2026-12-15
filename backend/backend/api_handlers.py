"""
Tashqi API larga so'rovlar — CBU, bank.uz, Binance, CoinGecko, metallar, banks_data.json.

Har bir manba keshlanadi: Render free tier'da har so'rovda tashqi saytni chaqirish
sekin va bank.uz/CoinGecko tomonidan bloklanish xavfini oshiradi.
"""
import asyncio
import json
import logging
import time
from pathlib import Path
from typing import Awaitable, Callable, Dict, List, Optional

import aiohttp

from backend.bankuz_parser import merge_sides, parse_bankuz_html, to_legacy

logger = logging.getLogger(__name__)

_TIMEOUT = aiohttp.ClientTimeout(total=15, connect=8)
_UA = (
    "Mozilla/5.0 (X11; Linux x86_64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/124.0.0.0 Safari/537.36"
)
BANKS_DATA_FILE = Path(__file__).resolve().parents[1] / "banks_data.json"


def _session(**kwargs) -> aiohttp.ClientSession:
    return aiohttp.ClientSession(headers={"User-Agent": _UA}, timeout=_TIMEOUT, **kwargs)


class TTLCache:
    """
    Bitta qiymat uchun kesh: muddati o'tmagan bo'lsa qaytaradi, aks holda bitta
    so'rov bilan yangilaydi (bir vaqtdagi so'rovlar tashqi API'ni ko'paytirmaydi).
    Yangilash muvaffaqiyatsiz bo'lsa — `max_stale` sekundgacha eski qiymat beriladi.
    """

    def __init__(self, ttl: float, max_stale: float = 0):
        self.ttl = ttl
        self.max_stale = max_stale
        self.value = None
        self.ts = 0.0
        self._lock = asyncio.Lock()

    def _age(self) -> float:
        return time.time() - self.ts

    def fresh(self):
        return self.value if self.value is not None and self._age() < self.ttl else None

    async def get(self, fetch: Callable[[], Awaitable]):
        cached = self.fresh()
        if cached is not None:
            return cached
        async with self._lock:
            cached = self.fresh()
            if cached is not None:
                return cached
            try:
                value = await fetch()
            except Exception as e:
                logger.warning("Kesh yangilash xatosi: %s", type(e).__name__)
                value = None
            if value:
                self.value, self.ts = value, time.time()
                return value
            if self.value is not None and self._age() < self.ttl + self.max_stale:
                return self.value
            return None


# ── CBU (Markaziy Bank) ────────────────────────────────────────────────────────

class CBUHandler:
    _URL = "https://cbu.uz/uz/arkhiv-kursov-valyut/json/"
    CURRENCIES = ("USD", "EUR", "RUB", "GBP", "JPY", "CNY", "KZT", "TRY", "CHF")
    _cache = TTLCache(ttl=300, max_stale=6 * 3600)

    @staticmethod
    def _parse(data: list) -> Dict:
        result = {}
        for item in data or []:
            ccy = (item.get("Ccy") or "").strip()
            if ccy not in CBUHandler.CURRENCIES:
                continue
            try:
                result[ccy] = {
                    "rate": round(float(item["Rate"]), 2),
                    "diff": round(float(item.get("Diff") or 0), 2),
                    "date": item.get("Date", ""),
                }
            except (KeyError, TypeError, ValueError):
                continue
        return result

    @staticmethod
    async def _fetch() -> Optional[Dict]:
        async with _session() as s:
            async with s.get(CBUHandler._URL, headers={"Accept": "application/json"}) as r:
                if r.status != 200:
                    logger.warning("CBU status: %s", r.status)
                    return None
                data = await r.json(content_type=None)
        return CBUHandler._parse(data) or None

    @staticmethod
    async def get_rates() -> Optional[Dict]:
        """{"USD": {"rate": 12850.0, "diff": 12.5, "date": "17.11.2026"}, ...} — 5 daqiqa keshlangan."""
        return await CBUHandler._cache.get(CBUHandler._fetch)

    @staticmethod
    async def get_flat_rates() -> Dict[str, float]:
        raw = await CBUHandler.get_rates() or {}
        return {ccy: info["rate"] for ccy, info in raw.items()}


# ── bank.uz (tijorat banklari) ────────────────────────────────────────────────

class BankUzHandler:
    _URL = "https://bank.uz/uz/currency"
    _HEADERS = {
        "User-Agent": _UA,
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "uz,en;q=0.5",
        "Referer": "https://bank.uz/",
    }
    # /api/banks va /banklar har bosilganda bank.uz ni chaqirmasligi uchun 10 daqiqa kesh
    _cache = TTLCache(ttl=600, max_stale=6 * 3600)

    @staticmethod
    async def _fetch_parsed() -> Optional[dict]:
        async with aiohttp.ClientSession(headers=BankUzHandler._HEADERS, timeout=_TIMEOUT) as s:
            async with s.get(BankUzHandler._URL) as r:
                if r.status != 200:
                    logger.warning("bank.uz status: %s", r.status)
                    return None
                html = await r.text(encoding="utf-8", errors="replace")
        parsed = parse_bankuz_html(html)
        return parsed if any(s["buy"] or s["sell"] for s in parsed.values()) else None

    @staticmethod
    async def get_parsed() -> Optional[dict]:
        """{"USD": {"buy": [(nom, kurs)], "sell": [...]}, ...} — keshlangan."""
        return await BankUzHandler._cache.get(BankUzHandler._fetch_parsed)

    @staticmethod
    async def get_commercial_rates() -> Optional[Dict]:
        """Eski format: {"buying_usd": [("Kapitalbank", 12820), ...], "selling_usd": [...], ...}."""
        parsed = await BankUzHandler.get_parsed()
        return to_legacy(parsed) if parsed else None

    @staticmethod
    async def get_miniapp_rates() -> Optional[Dict]:
        """Mini App formati: {"USD": [{name, buy, sell, spread}], ...}."""
        parsed = await BankUzHandler.get_parsed()
        if not parsed:
            return None
        return {ccy: merge_sides(sides["buy"], sides["sell"]) for ccy, sides in parsed.items()}


# ── banks_data.json (GitHub Actions yozadi) ────────────────────────────────────

class BanksDataFile:
    """
    Actions har kuni yangilaydigan JSON. Avval GitHub raw (eng yangi), bo'lmasa
    diskdagi nusxa (deploy paytidagi) o'qiladi.
    """
    _cache = TTLCache(ttl=1800, max_stale=24 * 3600)

    @staticmethod
    def read_disk() -> Optional[dict]:
        try:
            return json.loads(BANKS_DATA_FILE.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None

    @staticmethod
    async def _fetch_remote() -> Optional[dict]:
        from core.config import BANKS_DATA_URL

        if not BANKS_DATA_URL:
            return None
        async with _session() as s:
            async with s.get(BANKS_DATA_URL) as r:
                if r.status != 200:
                    return None
                data = await r.json(content_type=None)
        return data if isinstance(data, dict) and data.get("data") else None

    @staticmethod
    async def load() -> Optional[dict]:
        async def _fetch():
            try:
                remote = await BanksDataFile._fetch_remote()
            except Exception as e:
                logger.warning("banks_data.json (remote) xatosi: %s", type(e).__name__)
                remote = None
            return remote or BanksDataFile.read_disk()

        return await BanksDataFile._cache.get(_fetch)


# ── Binance P2P (USDT/UZS) ───────────────────────────────────────────────────

class BinanceP2PHandler:
    _URL = "https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search"
    TRADE_TYPES = ("BUY", "SELL")
    # CONTRACT: server kesh 2 daqiqa; manba ishlamasa 10 daqiqagacha eski natija
    _caches = {t: TTLCache(ttl=120, max_stale=600) for t in TRADE_TYPES}

    @staticmethod
    def _payload(trade_type: str) -> dict:
        return {
            "fiat": "UZS", "page": 1, "rows": 10,
            "tradeType": trade_type,
            "asset": "USDT", "countries": [], "proMerchantAds": False,
            "shieldMerchantAds": False, "filterType": "all",
            "periods": [], "additionalKycVerifyFilter": 0,
            "publisherType": None, "payTypes": [], "classifies": ["mass"],
        }

    @staticmethod
    def _offer(ad: dict) -> dict:
        adv, advertiser = ad["adv"], ad["advertiser"]
        return {
            "price": float(adv["price"]),
            "min": float(adv["minSingleTransAmount"]),
            "max": float(adv.get("dynamicMaxSingleTransAmount") or adv["maxSingleTransAmount"]),
            "nick": advertiser.get("nickName", ""),
            "orders": int(advertiser.get("monthOrderCount") or 0),
            "rate": round(float(advertiser.get("monthFinishRate") or 0) * 100, 1),
        }

    @staticmethod
    async def _fetch(trade_type: str) -> Optional[List[dict]]:
        headers = {"Content-Type": "application/json", "Referer": "https://p2p.binance.com/"}
        async with _session() as s:
            async with s.post(
                BinanceP2PHandler._URL, json=BinanceP2PHandler._payload(trade_type),
                headers=headers, timeout=aiohttp.ClientTimeout(total=10),
            ) as r:
                if r.status != 200:
                    logger.warning("Binance P2P status: %s", r.status)
                    return None
                data = await r.json(content_type=None)
        offers = []
        for ad in (data or {}).get("data") or []:
            try:
                offers.append(BinanceP2PHandler._offer(ad))
            except (KeyError, TypeError, ValueError):
                continue
        return offers or None

    @staticmethod
    async def get_offers(trade_type: str) -> Optional[List[dict]]:
        cache = BinanceP2PHandler._caches[trade_type]
        return await cache.get(lambda: BinanceP2PHandler._fetch(trade_type))


# ── Kripto (Binance → CoinGecko) ──────────────────────────────────────────────

class CryptoHandler:
    _BINANCE_URL = "https://api.binance.com/api/v3/ticker/24hr"
    _BINANCE_MAP = {"BTCUSDT": "BTC", "ETHUSDT": "ETH", "SOLUSDT": "SOL", "TONUSDT": "TON"}
    _CG_URL = (
        "https://api.coingecko.com/api/v3/simple/price"
        "?ids=bitcoin,ethereum,solana,the-open-network"
        "&vs_currencies=usd&include_24hr_change=true"
    )
    _CG_MAP = {"bitcoin": "BTC", "ethereum": "ETH", "solana": "SOL", "the-open-network": "TON"}

    @staticmethod
    def _decimals(p: float) -> int:
        if p >= 100:
            return 0
        if p >= 1:
            return 2
        if p >= 0.01:
            return 4
        return 6

    @staticmethod
    def _entry(price: float, change: float) -> dict:
        return {"price": round(price, CryptoHandler._decimals(price)), "change_24h": round(change, 2)}

    @staticmethod
    async def _from_binance() -> Optional[Dict]:
        params = {"symbols": json.dumps(list(CryptoHandler._BINANCE_MAP), separators=(",", ":"))}
        async with _session() as s:
            async with s.get(CryptoHandler._BINANCE_URL, params=params) as r:
                if r.status != 200:
                    return None
                data = await r.json(content_type=None)
        result = {}
        for item in data or []:
            ticker = CryptoHandler._BINANCE_MAP.get(item.get("symbol", ""))
            price = float(item.get("lastPrice") or 0)
            if ticker and price:
                result[ticker] = CryptoHandler._entry(price, float(item.get("priceChangePercent") or 0))
        return result or None

    @staticmethod
    async def _from_coingecko() -> Optional[Dict]:
        async with _session() as s:
            async with s.get(CryptoHandler._CG_URL) as r:
                if r.status != 200:
                    return None
                raw = await r.json(content_type=None)
        result = {}
        for coin_id, ticker in CryptoHandler._CG_MAP.items():
            item = raw.get(coin_id) or {}
            price = float(item.get("usd") or 0)
            if price:
                result[ticker] = CryptoHandler._entry(price, float(item.get("usd_24h_change") or 0))
        return result or None

    @staticmethod
    async def get_crypto_prices() -> Optional[Dict]:
        """{"BTC": {"price": 97000, "change_24h": 1.2}, ..., "USDT": {...}}"""
        for source in (CryptoHandler._from_binance, CryptoHandler._from_coingecko):
            try:
                result = await source()
            except Exception as e:
                logger.warning("Kripto manba xatosi (%s): %s", source.__name__, type(e).__name__)
                continue
            if result:
                result["USDT"] = {"price": 1.0, "change_24h": 0.0}
                return result
        return None


# ── Metallar (Coinbase → PAXG) ────────────────────────────────────────────────

class MetalsHandler:
    _CB_GOLD = "https://api.coinbase.com/v2/prices/XAU-USD/spot"
    _CB_SILVER = "https://api.coinbase.com/v2/prices/XAG-USD/spot"
    # PAXG (oltin bilan ta'minlangan token) — faqat oltin uchun zaxira
    _URL_PAXG = "https://api.coingecko.com/api/v3/simple/price?ids=pax-gold&vs_currencies=usd"

    @staticmethod
    async def _coinbase_price(url: str) -> Optional[float]:
        try:
            async with _session() as s:
                async with s.get(url) as r:
                    if r.status != 200:
                        return None
                    data = await r.json(content_type=None)
            amount = (data.get("data") or {}).get("amount")
            return round(float(amount), 2) if amount else None
        except Exception as e:
            logger.debug("Coinbase metals xatosi: %s", type(e).__name__)
            return None

    @staticmethod
    async def _paxg_price() -> Optional[float]:
        try:
            async with _session() as s:
                async with s.get(MetalsHandler._URL_PAXG) as r:
                    if r.status != 200:
                        return None
                    raw = await r.json(content_type=None)
            value = (raw.get("pax-gold") or {}).get("usd")
            return round(float(value), 2) if value else None
        except Exception as e:
            logger.debug("PAXG xatosi: %s", type(e).__name__)
            return None

    @staticmethod
    async def get_metals_prices() -> Optional[Dict]:
        """{"Gold": 4560.0, "Silver": 32.5} (USD / troy untsiya)"""
        gold, silver = await asyncio.gather(
            MetalsHandler._coinbase_price(MetalsHandler._CB_GOLD),
            MetalsHandler._coinbase_price(MetalsHandler._CB_SILVER),
        )
        if not gold:
            gold = await MetalsHandler._paxg_price()
        result = {}
        if gold:
            result["Gold"] = gold
        if silver:
            result["Silver"] = silver
        return result or None


# ── Top 250 kripto ────────────────────────────────────────────────────────────

class CryptoTopHandler:
    """Top 250 kriptovalyuta market cap bo'yicha — 5 daqiqa keshlangan."""
    _URL = (
        "https://api.coingecko.com/api/v3/coins/markets"
        "?vs_currency=usd&order=market_cap_desc"
        "&per_page=250&page=1&sparkline=false"
        "&price_change_percentage=24h"
    )
    _cache = TTLCache(ttl=300, max_stale=3600)

    @staticmethod
    def _item(c: dict) -> dict:
        change = round(c.get("price_change_percentage_24h") or 0, 2)
        market_cap = c.get("market_cap") or 0
        return {
            "id": c.get("id", ""),
            "symbol": (c.get("symbol") or "").upper(),
            "name": c.get("name", ""),
            "image": c.get("image", ""),
            "rank": c.get("market_cap_rank") or 9999,
            "price": c.get("current_price") or 0,
            "change_24h": change,
            "market_cap": market_cap,
            "volume": c.get("total_volume") or 0,
            # Koin detalidagi "Muomalada" va "ATH" (frontend _cryptoFromBackend shularni o'qiydi)
            "circulating_supply": c.get("circulating_supply") or 0,
            "ath": c.get("ath") or 0,
            # Eski nomlar — mavjud frontend kodi buzilmasligi uchun
            "change": change,
            "mcap": market_cap,
        }

    @staticmethod
    async def _fetch() -> Optional[list]:
        async with _session() as s:
            async with s.get(CryptoTopHandler._URL, headers={"Accept": "application/json"}) as r:
                if r.status != 200:
                    logger.warning("CoinGecko top250 status: %s", r.status)
                    return None
                data = await r.json(content_type=None)
        if not isinstance(data, list) or len(data) < 10:
            return None
        return [CryptoTopHandler._item(c) for c in data if isinstance(c, dict)]

    @staticmethod
    async def get_top() -> Optional[list]:
        return await CryptoTopHandler._cache.get(CryptoTopHandler._fetch)
