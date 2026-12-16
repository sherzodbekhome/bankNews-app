"""
Admin endpointlari uchun umumiy dekorator (CONTRACT §3.2).

Alohida modulda: admin_handler, audit, admin_users va boshqalar uni bir-birini import qilmasdan ishlatadi.
"""
import functools

from aiohttp import web

from backend import http_utils as http
from backend.auth_handler import (
    DB_DOWN,
    UNAUTHORIZED,
    authenticate,
    blocked_response,
    is_env_admin,
    is_principal_blocked,
)
from core.database import DBUnavailable


def require_admin(handler):
    """401 — token yo'q/noto'g'ri, 403 — admin emas yoki bloklangan, 503 — DB yo'q."""
    @functools.wraps(handler)
    async def wrapper(request: web.Request):
        principal = await authenticate(request)
        if principal is None:
            return http.error(UNAUTHORIZED, 401)
        if not principal.is_admin:
            return http.error("Ruxsat yo'q", 403)
        # Avval bloklangan odam keyin sozlamalardagi admin ro'yxatiga qo'shilsa ham panelga kira olmasin.
        # Env adminlari bundan mustasno: ular "qulflanib qolish"dan himoya (CONTRACT §3.2)
        if not is_env_admin(principal) and await is_principal_blocked(principal):
            return blocked_response()
        try:
            return await handler(request, principal)
        except DBUnavailable:
            return http.error(DB_DOWN, 503)
    return wrapper


def page_number(request: web.Request) -> int:
    """?page= — noto'g'ri qiymat 1 ga aylanadi (400 emas: jadval baribir ochilsin)."""
    try:
        return max(1, min(int(request.query.get("page") or 1), 10000))
    except ValueError:
        return 1
