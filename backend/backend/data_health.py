"""
Ma'lumot manbasi holati (CONTRACT §3.2).

GET  /api/admin/data-health  — banks_data.json qanchalik yangi (13 soatdan eski = stale) va
                               update-banks.yml workflow ning oxirgi ishga tushishlari (GitHub public API)
POST /api/admin/data-refresh — update-banks.yml ga workflow_dispatch (sozlamadagi github_token bilan)
GitHub javob bermasa (oflayn, limit) — workflow: null, sahifa baribir ochiladi.
"""
import logging
import time
from datetime import datetime, timezone
from typing import Optional

import aiohttp
from aiohttp import web

from backend import audit
from backend import http_utils as http
from backend.admin_auth import require_admin
from backend.api_handlers import BanksDataFile
from core import config
from core.settings import settings

logger = logging.getLogger(__name__)

GITHUB_API = "https://api.github.com"
STALE_AFTER_MIN = 13 * 60
WORKFLOW_CACHE_TTL = 5 * 60
WORKFLOW_ERROR_TTL = 60          # xato bo'lsa tezroq qayta uriniladi
BANKS_CACHE_TTL = 60
REFRESH_COOLDOWN = 60
RUNS_SHOWN = 5
_TIMEOUT = aiohttp.ClientTimeout(total=8, connect=4)

_workflow_cache: dict = {}       # {"value": ..., "expires": monotonic}
_banks_cache: dict = {}
_last_refresh = {"at": 0.0}


def clear_cache() -> None:
    _workflow_cache.clear()
    _banks_cache.clear()
    _last_refresh["at"] = 0.0


# ── banks_data.json ───────────────────────────────────────────────────────────

def _parse_iso(value) -> Optional[datetime]:
    if not isinstance(value, str) or not value:
        return None
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def summarize_banks_data(data: Optional[dict], now: Optional[datetime] = None) -> dict:
    now = now or datetime.now(timezone.utc)
    data = data if isinstance(data, dict) else {}
    updated = _parse_iso(data.get("updated"))
    age = int((now - updated).total_seconds() // 60) if updated else None
    banks = data.get("data") if isinstance(data.get("data"), dict) else {}
    return {
        "updated": data.get("updated"),
        "age_minutes": age,
        "stale": age is None or age > STALE_AFTER_MIN,
        "source": data.get("source"),
        "currencies": {ccy: {"banks": len(rows)} for ccy, rows in banks.items() if isinstance(rows, list)},
        "cbu": data.get("cbu") or {},
        "metals": data.get("metals") or None,
        "metals_updated": data.get("metals_updated"),
    }


async def _load_banks_data() -> Optional[dict]:
    """Admin eng yangi holatni ko'rishi kerak: umumiy 30 daqiqalik kesh emas, o'zining 60 s keshi."""
    if _banks_cache and time.monotonic() < _banks_cache["expires"]:
        return _banks_cache["value"]
    try:
        value = await BanksDataFile._fetch_remote()
    except Exception as e:
        logger.info("banks_data.json (remote) o'qilmadi: %s", type(e).__name__)
        value = None
    value = value or BanksDataFile.read_disk()
    _banks_cache.update(value=value, expires=time.monotonic() + BANKS_CACHE_TTL)
    return value


# ── GitHub ────────────────────────────────────────────────────────────────────

def _github_headers(with_token: bool = True) -> dict:
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "banknews-backend",
               "X-GitHub-Api-Version": "2022-11-28"}
    token = settings.get("github_token") if with_token else ""
    if token:
        # Token bilan limit yuqori (5000/soat); tokensiz public API ham ishlaydi (60/soat)
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _workflow_url(suffix: str) -> str:
    return f"{GITHUB_API}/repos/{config.GITHUB_REPO}/actions/workflows/{config.DATA_WORKFLOW}/{suffix}"


def _run_item(run: dict) -> dict:
    return {key: run.get(key) for key in ("id", "status", "conclusion", "created_at", "html_url")}


async def _get_runs(with_token: bool):
    """(HTTP kod, JSON yoki None)."""
    async with aiohttp.ClientSession(timeout=_TIMEOUT, headers=_github_headers(with_token)) as session:
        async with session.get(_workflow_url("runs"), params={"per_page": str(RUNS_SHOWN)}) as response:
            if response.status != 200:
                return response.status, None
            return 200, await response.json(content_type=None)


async def fetch_workflow_runs() -> Optional[dict]:
    """{runs:[...]} yoki None (oflayn / GitHub xatosi)."""
    status, payload = await _get_runs(with_token=True)
    if status in (401, 403) and settings.get("github_token"):
        # Token noto'g'ri/muddati o'tgan — public repo tarixi tokensiz ham o'qiladi
        logger.info("GitHub token rad etildi (HTTP %s) — tokensiz o'qiladi", status)
        status, payload = await _get_runs(with_token=False)
    if status != 200:
        logger.info("GitHub workflow runs: HTTP %s", status)
        return None
    runs = payload.get("workflow_runs") if isinstance(payload, dict) else None
    return {"runs": [_run_item(r) for r in runs[:RUNS_SHOWN] if isinstance(r, dict)]} if runs is not None else None


async def workflow_status() -> Optional[dict]:
    if _workflow_cache and time.monotonic() < _workflow_cache["expires"]:
        return _workflow_cache["value"]
    try:
        value = await fetch_workflow_runs()
    except Exception as e:
        logger.info("GitHub API ga ulanib bo'lmadi: %s", type(e).__name__)
        value = None
    ttl = WORKFLOW_CACHE_TTL if value is not None else WORKFLOW_ERROR_TTL
    _workflow_cache.update(value=value, expires=time.monotonic() + ttl)
    return value


async def dispatch_workflow(token: str) -> int:
    """GitHub javob kodi (204 — muvaffaqiyat). Tarmoq xatosi — exception."""
    headers = {**_github_headers(), "Authorization": f"Bearer {token}"}
    async with aiohttp.ClientSession(timeout=_TIMEOUT, headers=headers) as session:
        async with session.post(_workflow_url("dispatches"), json={"ref": config.GITHUB_BRANCH}) as response:
            return response.status


# ── Endpointlar ───────────────────────────────────────────────────────────────

@require_admin
async def handle_data_health(request: web.Request, principal) -> web.Response:
    await settings.refresh()
    return http.ok(
        banks_data=summarize_banks_data(await _load_banks_data()),
        workflow=await workflow_status(),
        can_trigger=bool(settings.get("github_token")),
    )


@require_admin
async def handle_data_refresh(request: web.Request, principal) -> web.Response:
    await settings.refresh()
    token = settings.get("github_token")
    if not token:
        return http.error("GitHub token sozlanmagan (Sozlamalar → Integratsiyalar)", 400, code="no_token")
    if time.monotonic() - _last_refresh["at"] < REFRESH_COOLDOWN:
        return http.error("Yangilash yaqinda boshlangan, biroz kuting", 429, code="cooldown")
    try:
        status = await dispatch_workflow(token)
    except Exception as e:
        logger.warning("workflow_dispatch yuborilmadi: %s", type(e).__name__)
        return http.error("GitHub ga ulanib bo'lmadi", 502, code="github_unreachable")
    if status != 204:
        logger.warning("workflow_dispatch rad etildi: HTTP %s", status)
        return http.error("GitHub so'rovni rad etdi — token huquqlarini tekshiring", 502, code="github_rejected")
    _last_refresh["at"] = time.monotonic()
    _workflow_cache.clear()
    _banks_cache.clear()
    await audit.record(principal, "data.refresh", config.DATA_WORKFLOW)
    return http.ok(message="Yangilash boshlandi — 1–3 daqiqada tayyor bo'ladi")


def register_routes(app: web.Application) -> None:
    app.router.add_get("/api/admin/data-health", handle_data_health)
    app.router.add_post("/api/admin/data-refresh", handle_data_refresh)
