"""
Admin amallari jurnali (CONTRACT §3.2: har bir yozuvchi admin amali audit_log ga yoziladi).

GET /api/admin/audit?page= → {ok, items:[{id, actor_uid, actor_name, action, target, details, created_at}]}
Sir qiymatlari jurnalga HECH QACHON yozilmaydi — faqat kalit nomi (masalan "gemini_api_key": "***").
"""
import json
import logging
from typing import Optional

from aiohttp import web

from backend import http_utils as http
from backend.admin_auth import page_number, require_admin
from core.database import DBUnavailable, db

logger = logging.getLogger(__name__)

PAGE_SIZE = 50


async def record(principal, action: str, target: Optional[str] = None, details: Optional[dict] = None) -> None:
    """Jurnal yozuvi. Amal allaqachon bajarilgan — jurnal xatosi uni bekor qilmasligi kerak."""
    try:
        await db.execute(
            "INSERT INTO audit_log(actor_uid, actor_name, action, target, details) VALUES($1,$2,$3,$4,$5)",
            principal.uid, principal.display[:120], action, (target or "")[:200] or None,
            json.dumps(details or {}, ensure_ascii=False, default=str),
        )
    except DBUnavailable:
        logger.warning("Audit yozilmadi: %s", action)


def _audit_row(row) -> dict:
    details = row["details"]
    if isinstance(details, str):
        try:
            details = json.loads(details)
        except ValueError:
            details = {}
    return {
        "id": row["id"], "actor_uid": row["actor_uid"], "actor_name": row["actor_name"],
        "action": row["action"], "target": row["target"], "details": details or {},
        "created_at": row["created_at"],
    }


async def list_entries(page: int, page_size: int = PAGE_SIZE) -> dict:
    rows = await db.fetch(
        "SELECT *, COUNT(*) OVER() AS total_count FROM audit_log ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2",
        page_size, (page - 1) * page_size,
    )
    total = rows[0]["total_count"] if rows else await db.fetchval("SELECT COUNT(*) FROM audit_log")
    return {"items": [_audit_row(r) for r in rows], "page": page, "page_size": page_size, "total": total}


@require_admin
async def handle_audit(request: web.Request, principal) -> web.Response:
    return http.ok(**await list_entries(page_number(request)))


def register_routes(app: web.Application) -> None:
    app.router.add_get("/api/admin/audit", handle_audit)
