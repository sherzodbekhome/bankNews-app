"""
GET /api/ai/analyze — real bank/CBU ma'lumotlariga asoslangan bozor tahlili.

Javob: {ok, analysis (oddiy matn, paragraflar \\n bilan), signals {buy, sell, hold}, ts, metrics}
  • ma'lumot: banks_data.json (GitHub raw yoki disk) + jonli CBU kursi
  • signallar qotirilgan 12500/13000 emas — 7 kunlik CBU trendi va bank spreadidan hisoblanadi
  • Gemini javobi 30 daqiqa keshlanadi; Gemini ishlamasa ma'lumotdan tuzilgan matn qaytadi
"""
import asyncio
import logging
import time
from datetime import date, timedelta
from statistics import mean
from typing import List, Optional

from aiohttp import web

from backend import http_utils as http
from backend.api_handlers import BanksDataFile, CBUHandler

logger = logging.getLogger(__name__)

AI_CACHE_TTL = 30 * 60
FALLBACK_CACHE_TTL = 5 * 60        # Gemini ishlamagan bo'lsa tezroq qayta urinamiz
TREND_DAYS = 7

_cache: dict = {"payload": None, "expires": 0.0}
_lock = asyncio.Lock()


# ── Hisob-kitoblar (sof funksiyalar — testlanadi) ─────────────────────────────

def trend_percent(history: List[dict], current: Optional[float], days: int = TREND_DAYS,
                  currency: str = "USD") -> Optional[float]:
    """So'nggi `days` kun ichidagi CBU kursi o'zgarishi, %. Tarix yetarli bo'lmasa None."""
    points = sorted(
        (h["date"], float(h[currency])) for h in history or []
        if h.get("date") and h.get(currency)
    )
    if not points:
        return None
    latest_date, latest_value = points[-1]
    latest = current or latest_value
    try:
        cutoff = (date.fromisoformat(latest_date) - timedelta(days=days)).isoformat()
    except ValueError:
        return None
    base_points = [value for day, value in points if day <= cutoff] or [points[0][1]]
    base = base_points[-1]
    if not base or (len(points) < 2 and not current):
        return None
    return round((latest - base) / base * 100, 3)


def spread_stats(banks: List[dict], reference: Optional[float]) -> dict:
    """Banklardagi o'rtacha spread (sotish - sotib olish) va eng foydali banklar."""
    pairs = [b for b in banks or [] if b.get("buy") and b.get("sell")]
    buyers = [b for b in banks or [] if b.get("buy")]
    sellers = [b for b in banks or [] if b.get("sell")]
    avg_spread = mean(b["sell"] - b["buy"] for b in pairs) if pairs else None
    return {
        "avg_spread": round(avg_spread, 2) if avg_spread is not None else None,
        "avg_spread_pct": round(avg_spread / reference * 100, 3) if avg_spread and reference else None,
        "best_buy": max(buyers, key=lambda b: b["buy"]) if buyers else None,
        "best_sell": min(sellers, key=lambda b: b["sell"]) if sellers else None,
        "banks": len(banks or []),
    }


def _strength(score: float) -> str:
    if score >= 0.5:
        return "🟢 Kuchli"
    if score >= 0.15:
        return "🟡 O'rtacha"
    return "🔴 Kuchsiz"


def derive_signals(trend_pct: Optional[float], spread_pct: Optional[float]) -> dict:
    """
    Oddiy, tushuntirsa bo'ladigan evristika (moliyaviy maslahat emas):
      • USD 7 kunda qimmatlashsa — "sotib olish" signali kuchayadi, "sotish" susayadi (va aksincha);
      • trend kichik yoki bank spreadi katta (almashtirish qimmat) — "kutish" kuchayadi.
    """
    trend = trend_pct or 0.0
    spread = spread_pct or 0.0
    hold_score = 0.6 if abs(trend) < 0.15 else (0.3 if abs(trend) < 0.5 else 0.0)
    if spread >= 1.0:
        hold_score += 0.3
    if trend_pct is None:
        return {"buy": "🟡 O'rtacha", "sell": "🟡 O'rtacha", "hold": _strength(max(hold_score, 0.3))}
    return {"buy": _strength(trend), "sell": _strength(-trend), "hold": _strength(hold_score)}


def _fmt(value: float, digits: int = 2) -> str:
    # Frontend bilan bir xil: minglar tor bo'linmas bo'shliq (U+00A0), kasr nuqta — "12 023.61".
    # Oddiy bo'shliqda raqam qator oxirida ikkiga bo'linib qolardi ("12 / 025 so'm")
    return f"{value:,.{digits}f}".replace(",", " ")


# ── Ma'lumot yig'ish ──────────────────────────────────────────────────────────

async def build_market_context() -> Optional[dict]:
    data_file, live_cbu = await asyncio.gather(
        BanksDataFile.load(), CBUHandler.get_flat_rates(), return_exceptions=True,
    )
    data_file = data_file if isinstance(data_file, dict) else {}
    live_cbu = live_cbu if isinstance(live_cbu, dict) else {}
    cbu = {**(data_file.get("cbu") or {}), **live_cbu}
    usd = cbu.get("USD")
    usd_banks = (data_file.get("data") or {}).get("USD") or []
    if not usd and not usd_banks:
        return None
    trend = trend_percent(data_file.get("history") or [], usd)
    spreads = spread_stats(usd_banks, usd)
    return {"cbu": cbu, "trend_7d_pct": trend, "spreads": spreads,
            "updated": data_file.get("updated")}


def market_summary(ctx: dict) -> str:
    """Gemini uchun ma'lumotlar bloki va zaxira matn uchun asos."""
    cbu, spreads, trend = ctx["cbu"], ctx["spreads"], ctx["trend_7d_pct"]
    lines = ["CBU rasmiy kurslari:"]
    for ccy in ("USD", "EUR", "RUB"):
        if cbu.get(ccy):
            lines.append(f"  {ccy} = {_fmt(cbu[ccy])} so'm")
    if trend is not None:
        lines.append(f"USD kursining so'nggi {TREND_DAYS} kunlik o'zgarishi: {trend:+.2f}%")
    if spreads["best_buy"]:
        b = spreads["best_buy"]
        lines.append(f"Dollarni eng qimmat sotib oladigan bank: {b['name']} — {_fmt(b['buy'], 0)} so'm")
    if spreads["best_sell"]:
        s = spreads["best_sell"]
        lines.append(f"Dollarni eng arzon sotadigan bank: {s['name']} — {_fmt(s['sell'], 0)} so'm")
    if spreads["avg_spread"] is not None:
        lines.append(f"Banklarda o'rtacha spread: {_fmt(spreads['avg_spread'], 0)} so'm")
    return "\n".join(lines)


def fallback_analysis(ctx: dict) -> str:
    """Gemini ishlamaganda — faqat haqiqiy raqamlardan tuzilgan oddiy matn."""
    cbu, spreads, trend = ctx["cbu"], ctx["spreads"], ctx["trend_7d_pct"]
    paragraphs = []
    if cbu.get("USD"):
        line = f"Dollarning rasmiy kursi (CBU): {_fmt(cbu['USD'])} so'm."
        if trend is not None:
            direction = "qimmatlashdi" if trend > 0 else ("arzonlashdi" if trend < 0 else "o'zgarmadi")
            line += f" So'nggi {TREND_DAYS} kunda dollar {abs(trend):.2f}% {direction}."
        paragraphs.append(line)
    bank_lines = []
    if spreads["best_buy"]:
        b = spreads["best_buy"]
        bank_lines.append(f"Dollarni eng qimmat sotib oladigan bank — {b['name']} ({_fmt(b['buy'], 0)} so'm).")
    if spreads["best_sell"]:
        s = spreads["best_sell"]
        bank_lines.append(f"Eng arzon sotadigan bank — {s['name']} ({_fmt(s['sell'], 0)} so'm).")
    if bank_lines:
        paragraphs.append(" ".join(bank_lines))
    if spreads["avg_spread"] is not None:
        paragraphs.append(
            f"Banklarda sotib olish va sotish orasidagi o'rtacha farq {_fmt(spreads['avg_spread'], 0)} so'm. "
            "Valyuta almashtirishdan oldin bir nechta bankni solishtiring."
        )
    return "\n\n".join(paragraphs) or "Bozor ma'lumotlari hozircha yetarli emas."


async def _build_payload() -> Optional[tuple]:
    from core.settings import settings
    from telegram_bot.ai_analyzer import get_ai_analyzer
    from telegram_bot.html_text import to_plain_text

    # Admin panelda o'zgartirilgan Gemini kaliti/modeli yoki ai_enabled darhol kuchga kirsin
    await settings.refresh()
    ctx = await build_market_context()
    if ctx is None:
        return None
    ai_text = to_plain_text(await get_ai_analyzer().analyze_web(market_summary(ctx)) or "")
    spreads = ctx["spreads"]
    payload = {
        "ok": True,
        "analysis": ai_text or fallback_analysis(ctx),
        "signals": derive_signals(ctx["trend_7d_pct"], spreads["avg_spread_pct"]),
        "ts": int(time.time()),
        "source": "ai" if ai_text else "data",
        "metrics": {
            "usd_cbu": ctx["cbu"].get("USD"),
            "trend_7d_pct": ctx["trend_7d_pct"],
            "avg_spread": spreads["avg_spread"],
            "avg_spread_pct": spreads["avg_spread_pct"],
            "data_updated": ctx["updated"],
        },
    }
    return payload, (AI_CACHE_TTL if ai_text else FALLBACK_CACHE_TTL)


async def handle_ai_analyze(request: web.Request) -> web.Response:
    """GET /api/ai/analyze"""
    if _cache["payload"] and time.time() < _cache["expires"]:
        return http.json_response(_cache["payload"])
    async with _lock:
        # Navbatda kutgan so'rovlar Gemini'ni qayta chaqirmasin
        if _cache["payload"] and time.time() < _cache["expires"]:
            return http.json_response(_cache["payload"])
        result = await _build_payload()
        if result is None:
            if _cache["payload"]:
                return http.json_response(_cache["payload"])
            return http.error("Bozor ma'lumotlari vaqtincha mavjud emas", 503)
        payload, ttl = result
        _cache.update(payload=payload, expires=time.time() + ttl)
        return http.json_response(payload)
