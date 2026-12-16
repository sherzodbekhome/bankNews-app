"""
APScheduler — kanal postlari, kurs ogohlantirishlari va kunlik tozalash.

Avto-post vaqtlari admin panel sozlamasidan (channel_post_times, Toshkent vaqti, standart
09:00, 15:00, 21:00): oxirgi vaqt — kripto + metallar, qolganlari — valyuta kurslari.
Vaqtlar panelda o'zgarishi mumkin, shuning uchun qotirilgan cron job emas, har daqiqada
bitta tick ishlaydi va vaqti kelgan slotni yuboradi (+ admin rejalashtirgan postlar).
Render free tier uxlab qolishi mumkin: /api/cron/tick ham run_due_posts() ni chaqiradi — o'tib
ketgan slotni 90 daqiqa ichida yetkazadi. Slot DB/Redis da atomik egallanadi, post ikki marta ketmaydi.
"""
import asyncio
import logging
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import List, Optional, Tuple
from zoneinfo import ZoneInfo

from core.database import DBUnavailable, db
from core.redis_manager import redis_mgr
from telegram_bot.html_text import sanitize_ai_html

logger = logging.getLogger(__name__)

try:
    from apscheduler.schedulers.asyncio import AsyncIOScheduler
    from apscheduler.triggers.cron import CronTrigger
    from apscheduler.triggers.interval import IntervalTrigger
    _APScheduler = True
except ImportError:
    AsyncIOScheduler = CronTrigger = IntervalTrigger = None
    _APScheduler = False
    logger.warning("apscheduler o'rnatilmagan — jadval o'chirilgan")

TASHKENT = ZoneInfo("Asia/Tashkent")

CATCH_UP_WINDOW = timedelta(minutes=90)
AUTO_TICK_SECONDS = 60
ALERT_INTERVAL_MIN = 15
FOOTER = "@BankNews_official"
BOT_LINK = '<a href="https://t.me/BankNews_Official_bot">📲 To\'liq kurs va valyuta hisob-kitobi uchun botga kiring</a>'


@dataclass
class Post:
    """Asosiy matn + ixtiyoriy AI bloki: AI bloki xato bersa post usiz qayta yuboriladi."""
    base: str
    ai_block: str = ""
    footer: str = FOOTER

    def render(self, with_ai: bool = True) -> str:
        parts = [self.base, self.ai_block if with_ai else "", self.footer]
        return "\n\n".join(p for p in parts if p)


def _ai_block(analysis: Optional[str]) -> str:
    safe = sanitize_ai_html(analysis or "")
    return f"🤖 <b>AI Tahlili</b>\n{safe}" if safe else ""


def post_plan(times) -> List[Tuple[str, int, int, str]]:
    """["09:00","15:00","21:00"] → [(slot_id, soat, daqiqa, tur)]: oxirgisi — kripto, qolganlari — valyuta."""
    parsed = set()
    for item in times or ():
        try:
            hour, minute = (int(part) for part in str(item).split(":"))
        except ValueError:
            continue
        if 0 <= hour < 24 and 0 <= minute < 60:
            parsed.add((hour, minute))
    ordered = sorted(parsed)
    last = len(ordered) - 1
    return [(f"auto_{h:02d}{m:02d}", h, m, "crypto" if last > 0 and i == last else "currency")
            for i, (h, m) in enumerate(ordered)]


class ChannelScheduler:
    def __init__(self):
        self._scheduler = AsyncIOScheduler(timezone=TASHKENT) if _APScheduler else None
        self._bot = None
        self._channels: List[str] = []
        self._memory_claims: set = set()

    def init(self, bot, channels: List[str]):
        self._bot = bot
        self._channels = list(channels)

    def channels(self) -> List[str]:
        """Admin panel sozlamasi (channel_id) → env CHANNEL_ID/CHANNELS → init() dagi ro'yxat."""
        from core.settings import channel_ids

        return channel_ids() or list(self._channels)

    # ── Ishga tushirish ───────────────────────────────────────────────────────

    def start(self):
        if not self._scheduler:
            return
        if self._bot:
            self._scheduler.add_job(
                self._auto_tick, IntervalTrigger(seconds=AUTO_TICK_SECONDS),
                id="channel_tick", replace_existing=True,
                misfire_grace_time=AUTO_TICK_SECONDS, coalesce=True, max_instances=1,
            )
            self._scheduler.add_job(
                self._check_alerts, IntervalTrigger(minutes=ALERT_INTERVAL_MIN),
                id="price_alerts", replace_existing=True,
                misfire_grace_time=300, coalesce=True, max_instances=1,
            )
        # user_actions va loglar cheksiz o'smasligi uchun
        self._scheduler.add_job(
            db.cleanup_old_data, CronTrigger(hour=3, minute=30, timezone=TASHKENT),
            id="cleanup_old_data", replace_existing=True,
            misfire_grace_time=6 * 3600, coalesce=True, max_instances=1,
        )
        self._scheduler.start()
        logger.info("Jadval ishga tushdi: %s", ", ".join(j.id for j in self._scheduler.get_jobs()))

    def stop(self):
        if self._scheduler and self._scheduler.running:
            self._scheduler.shutdown(wait=False)

    # ── Slot egallash ─────────────────────────────────────────────────────────

    async def _claim(self, slot: str, durable_only: bool) -> bool:
        """
        True — shu jarayon postni yuboradi. Avval DB, keyin Redis. Ikkalasi ham yo'q bo'lsa
        faqat xotira (restartdan keyin unutiladi) — shuning uchun cron catch-up unga tayanmaydi.
        """
        if db.available:
            try:
                return await db.claim_post_slot(slot)
            except DBUnavailable:
                pass
        try:
            return await redis_mgr.acquire_once(f"post:{slot}", ttl=2 * 86400)
        except Exception:
            pass
        if durable_only or slot in self._memory_claims:
            return False
        self._memory_claims.add(slot)
        return True

    async def _release(self, slot: str):
        self._memory_claims.discard(slot)
        await redis_mgr.release(f"post:{slot}")
        if db.available:
            try:
                await db.release_post_slot(slot)
            except DBUnavailable:
                pass

    # ── Postlar ───────────────────────────────────────────────────────────────

    async def _run_slot(self, job_id: str, kind: str, day: date, durable_only: bool) -> bool:
        if not self._bot or not self.channels():
            return False
        slot = f"{job_id}_{day.isoformat()}"
        if not await self._claim(slot, durable_only):
            return False
        try:
            post = await (self.build_currency_post() if kind == "currency" else self.build_crypto_metals_post())
        except Exception:
            logger.exception("Post tayyorlashda xato (%s)", slot)
            post = None
        if post is None:
            # Ma'lumot yo'q — slotni bo'shatamiz, keyingi tick qayta urinadi
            await self._release(slot)
            return False
        await self._send_post(post)
        return True

    async def _auto_tick(self):
        """Har daqiqa: vaqti kelgan avto-post slotlari va admin rejalashtirgan postlar."""
        from backend.channel_posts import deliver_due_posts
        from core.settings import settings

        try:
            await settings.refresh()
            await self.run_due_posts(durable_only=False)
            await deliver_due_posts(self._bot, self.channels())
        except Exception:
            logger.exception("Kanal tick xatosi")

    async def run_due_posts(self, now: Optional[datetime] = None, durable_only: bool = True) -> List[str]:
        """
        Vaqti kelgan, lekin hali yuborilmagan slotlarni yuboradi. durable_only=True (cron tick) —
        faqat DB/Redis egallashiga tayanadi: xotira restartdan keyin unutiladi va post qayta ketardi.
        """
        from core.settings import settings

        if not settings.get("channel_auto_enabled"):
            return []
        now = now or datetime.now(TASHKENT)
        posted = []
        for slot_id, hour, minute, kind in post_plan(settings.get("channel_post_times")):
            slot_time = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
            if slot_time <= now < slot_time + CATCH_UP_WINDOW:
                if await self._run_slot(slot_id, kind, now.date(), durable_only):
                    posted.append(slot_id)
        return posted

    async def _send_post(self, post: Post) -> int:
        from aiogram.exceptions import TelegramBadRequest

        delivered = 0
        channels = self.channels()
        for channel in channels:
            try:
                await self._bot.send_message(channel, post.render(True), parse_mode="HTML",
                                             disable_web_page_preview=True)
                delivered += 1
            except TelegramBadRequest as e:
                # Ko'pincha AI matnidagi HTML xatosi — AI blokisiz qayta yuboramiz
                logger.warning("Kanal post rad etildi (%s): %s — AI blokisiz qayta", channel, e.message)
                try:
                    await self._bot.send_message(channel, post.render(False), parse_mode="HTML",
                                                 disable_web_page_preview=True)
                    delivered += 1
                except Exception as e2:
                    logger.error("Kanal post xatosi (%s): %s", channel, type(e2).__name__)
            except Exception as e:
                logger.error("Kanal post xatosi (%s): %s", channel, type(e).__name__)
            await asyncio.sleep(0.5)
        logger.info("Kanal posti: %s/%s kanalga yuborildi", delivered, len(channels))
        return delivered

    async def build_currency_post(self) -> Optional[Post]:
        from backend.api_handlers import BankUzHandler, CBUHandler
        from telegram_bot.ai_analyzer import get_ai_analyzer
        from telegram_bot.bank_rates_formatter import BankRatesFormatter

        cbu_data, bank_data = await asyncio.gather(
            CBUHandler.get_rates(), BankUzHandler.get_commercial_rates(), return_exceptions=True,
        )
        cbu_data = None if isinstance(cbu_data, Exception) else cbu_data
        bank_data = None if isinstance(bank_data, Exception) else bank_data
        if not cbu_data and not bank_data:
            return None

        cbu_rates = {}
        for ccy, info in (cbu_data or {}).items():
            cbu_rates[ccy] = info.get("rate", 0)
            cbu_rates[f"diff_{ccy.lower()}"] = info.get("diff", 0)
        if bank_data:
            bank_data = {**bank_data, "cbu_rate": cbu_rates}

        base = BankRatesFormatter.format_complete_rates(currency_rates=cbu_rates, bank_data=bank_data)
        analysis = await get_ai_analyzer().analyze_currency(cbu_rates, bank_data)
        return Post(base=base, ai_block=_ai_block(analysis))

    async def build_crypto_metals_post(self) -> Optional[Post]:
        from backend.api_handlers import CBUHandler, CryptoHandler, MetalsHandler
        from telegram_bot.ai_analyzer import get_ai_analyzer
        from telegram_bot.formatters import MessageFormatter

        cbu_data, crypto_data, metals_data = await asyncio.gather(
            CBUHandler.get_rates(), CryptoHandler.get_crypto_prices(), MetalsHandler.get_metals_prices(),
            return_exceptions=True,
        )
        cbu_data = None if isinstance(cbu_data, Exception) else cbu_data
        crypto_data = None if isinstance(crypto_data, Exception) else crypto_data
        metals_data = None if isinstance(metals_data, Exception) else metals_data
        if not crypto_data and not metals_data:
            return None

        usd_rate = ((cbu_data or {}).get("USD") or {}).get("rate")
        flat_crypto = {k: v["price"] for k, v in (crypto_data or {}).items() if "price" in v}
        parts = []
        if flat_crypto:
            parts.append(MessageFormatter.format_crypto_post(flat_crypto, usd_rate))
        if metals_data:
            parts.append(MessageFormatter.format_metals_section(metals_data, usd_rate))
        analysis = await get_ai_analyzer().analyze_crypto_metals(flat_crypto, metals_data or {})
        return Post(base="\n\n".join(parts), ai_block=_ai_block(analysis), footer=f"{BOT_LINK}\n{FOOTER}")

    async def _check_alerts(self):
        from backend.alerts import check_alerts

        try:
            await check_alerts(self._bot)
        except Exception:
            logger.exception("Alert tekshiruvida xato")


scheduler = ChannelScheduler()
