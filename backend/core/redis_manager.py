"""
Redis Manager — distributed rate limiting va bir martalik qulflar (lock).
REDIS_URL bo'sh bo'lsa o'chiq: in-memory fallback ishlatiladi (bitta process uchun yetarli).
"""
import logging
import time
from collections import defaultdict
from typing import Dict, List

logger = logging.getLogger(__name__)

try:
    import redis.asyncio as aioredis
    _REDIS_LIB = True
except ImportError:
    aioredis = None
    _REDIS_LIB = False


class RedisManager:
    def __init__(self):
        self._redis = None
        self._mem_rl: Dict[str, List[float]] = defaultdict(list)  # fallback

    # ── Ulanish ────────────────────────────────────────────────────────────────

    async def connect(self, url: str):
        if not url:
            logger.info("Redis o'chiq (REDIS_URL bo'sh) — in-memory rate limit")
            return
        if not _REDIS_LIB:
            logger.warning("redis moduli o'rnatilmagan — in-memory fallback")
            return
        try:
            self._redis = aioredis.from_url(
                url,
                encoding="utf-8",
                decode_responses=True,
                socket_connect_timeout=5,
                socket_timeout=5,
                retry_on_timeout=True,
                health_check_interval=30,
            )
            await self._redis.ping()
            logger.info("Redis ulanish muvaffaqiyatli")
        except Exception as e:
            # URL ichida parol bo'lishi mumkin — faqat xato turini yozamiz
            logger.warning("Redis ulanmadi (%s) — in-memory fallback", type(e).__name__)
            self._redis = None

    async def close(self):
        if self._redis:
            try:
                await self._redis.aclose()
            except Exception:
                pass
            self._redis = None

    @property
    def available(self) -> bool:
        return self._redis is not None

    # ── Rate Limiting ──────────────────────────────────────────────────────────

    async def check_rate_limit(self, key, limit: int = 20, window: int = 60) -> bool:
        """True — ruxsat, False — limit oshdi. key: user_id yoki "cb:<user_id>" kabi."""
        if self._redis is not None:
            return await self._redis_rate_limit(str(key), limit, window)
        return self._mem_rate_limit(str(key), limit, window)

    async def _redis_rate_limit(self, key: str, limit: int, window: int) -> bool:
        redis_key = f"rl:{key}"
        try:
            pipe = self._redis.pipeline()
            now = time.time()
            pipe.zremrangebyscore(redis_key, 0, now - window)
            pipe.zadd(redis_key, {str(now): now})
            pipe.zcard(redis_key)
            pipe.expire(redis_key, window + 1)
            results = await pipe.execute()
            return results[2] <= limit
        except Exception as e:
            logger.debug("Redis rate limit xatosi: %s", type(e).__name__)
            return self._mem_rate_limit(key, limit, window)

    def _mem_rate_limit(self, key: str, limit: int, window: int) -> bool:
        now = time.time()
        history = [t for t in self._mem_rl[key] if now - t < window]
        history.append(now)
        self._mem_rl[key] = history
        if len(self._mem_rl) > 50_000:
            # Xotira cheksiz o'smasligi uchun eski kalitlarni tozalaymiz
            self._mem_rl = defaultdict(list, {k: v for k, v in self._mem_rl.items() if v and now - v[-1] < window})
        return len(history) <= limit

    # ── Bir martalik qulf ─────────────────────────────────────────────────────

    async def acquire_once(self, key: str, ttl: int) -> bool:
        """SET NX: True — qulf olindi. Redis yo'q bo'lsa ValueError (chaqiruvchi boshqa usul tanlaydi)."""
        if self._redis is None:
            raise ValueError("redis o'chiq")
        return bool(await self._redis.set(f"once:{key}", "1", nx=True, ex=ttl))

    async def release(self, key: str):
        if self._redis is not None:
            try:
                await self._redis.delete(f"once:{key}")
            except Exception:
                pass


redis_mgr = RedisManager()
