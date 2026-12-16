"""
Bank depozit/kredit mahsulotlari (CONTRACT §2, §3.1, §3.2).

GET    /api/bank-products?kind=deposit|credit   — ochiq, faqat faollar, 5 daqiqa kesh
GET    /api/admin/bank-products                  — nofaollar ham
POST   /api/admin/bank-products                  — {bank, kind, rate, min_amount?, max_amount?, term_months?, note?, as_of?}
PUT    /api/admin/bank-products/{id}             — qisman maydonlar (+ active)
DELETE /api/admin/bank-products/{id}             — active=false (tarix saqlanadi)
Jadval bo'sh bo'lsa frontend/modules/calculator-data.js dagi qiymatlar bilan BIR MARTA to'ldiriladi.
"""
import math
import re
import time
from datetime import date
from decimal import Decimal
from typing import Optional, Tuple

from aiohttp import web

from backend import audit
from backend import http_utils as http
from backend.admin_auth import require_admin
from backend.analytics import tashkent_today
from backend.auth_handler import DB_DOWN
from core.database import DBUnavailable, db

KINDS = ("deposit", "credit")
CACHE_TTL = 5 * 60
MAX_AMOUNT = 10 ** 13
SEED_AS_OF = date(2026, 12, 15)
SEED_NOTE = "Tekshirilmagan — admin yangilashi kerak"

# frontend/modules/calculator-data.js (DEP_BANKS: name, dep %, minAmt) — o'sha fayldan ko'chirilgan
SEED_DEPOSITS = (
    ("Anorbank", "25.5", 500000), ("TBC Bank", "25", 1000000), ("Kapitalbank", "24", 1000000),
    ("Davr bank", "24", 500000), ("Hamkorbank", "23.5", 1000000), ("Ipak Yuli Bank", "23", 1000000),
    ("Trastbank", "23", 500000), ("Agrobank", "22", 500000), ("Asakabank", "22", 1000000),
    ("Xalq Banki", "21", 500000), ("Ziraat Bank", "20", 1000000), ("O‘zsanoatqurilishbank", "20", 500000),
)
# KRED_BANKS: name, kred %, max
SEED_CREDITS = (
    ("Xalq Banki", "22", 500000000), ("Agrobank", "23", 200000000), ("Asakabank", "24", 300000000),
    ("O‘zsanoatqurilishbank", "24", 200000000), ("TBC Bank", "25", 150000000),
    ("Ipak Yuli Bank", "25", 200000000), ("Kapitalbank", "26", 250000000), ("Hamkorbank", "26", 200000000),
    ("Davr bank", "27", 100000000), ("Trastbank", "27", 100000000), ("Anorbank", "28", 150000000),
)

_PUBLIC_COLUMNS = ("id, bank, kind, rate, min_amount, max_amount, term_months, currency, note, "
                   "as_of, updated_at")
_cache: dict = {}            # kind ("" = hammasi) → (vaqt, items)


def clear_cache() -> None:
    _cache.clear()


# ── Boshlang'ich to'ldirish ───────────────────────────────────────────────────

def _seed_rows() -> list:
    rows = [(bank, "deposit", Decimal(rate), Decimal(amount), None) for bank, rate, amount in SEED_DEPOSITS]
    rows += [(bank, "credit", Decimal(rate), None, Decimal(amount)) for bank, rate, amount in SEED_CREDITS]
    return rows


async def seed_if_empty() -> int:
    """Bitta SQL: jadval bo'sh bo'lsagina yoziladi (admin o'chirgan/yangilagan qiymatlar qaytmaydi)."""
    if not db.available:
        return 0
    rows = _seed_rows()
    result = await db.execute(
        """INSERT INTO bank_products(bank, kind, rate, min_amount, max_amount, currency, note, as_of, updated_by)
           SELECT t.bank, t.kind, t.rate, t.min_amount, t.max_amount, 'UZS', $6, $7, 'seed'
           FROM unnest($1::text[], $2::text[], $3::numeric[], $4::numeric[], $5::numeric[])
                AS t(bank, kind, rate, min_amount, max_amount)
           WHERE NOT EXISTS (SELECT 1 FROM bank_products)""",
        [r[0] for r in rows], [r[1] for r in rows], [r[2] for r in rows],
        [r[3] for r in rows], [r[4] for r in rows], SEED_NOTE, SEED_AS_OF,
    )
    inserted = int(str(result).split()[-1]) if result else 0
    if inserted:
        clear_cache()
    return inserted


# ── Validatsiya ───────────────────────────────────────────────────────────────

def _number(value, low: float, high: float, name: str) -> Tuple[Optional[Decimal], Optional[str]]:
    if isinstance(value, bool):
        return None, f"{name} raqam bo'lishi kerak"
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None, f"{name} raqam bo'lishi kerak"
    if not math.isfinite(number) or not low <= number <= high:
        return None, f"{name} {low:g}–{high:g} oralig'ida bo'lishi kerak"
    return Decimal(str(value)) if isinstance(value, str) else Decimal(repr(number)), None


def _optional_amount(value, name: str):
    if value is None or value == "":
        return None, None
    return _number(value, 0, MAX_AMOUNT, name)


def _parse_term(value):
    if value is None or value == "":
        return None, None
    if isinstance(value, bool) or not isinstance(value, (int, str)) or not str(value).isdecimal():
        return None, "term_months butun son bo'lishi kerak"
    term = int(value)
    return (term, None) if 1 <= term <= 600 else (None, "term_months 1–600 oralig'ida bo'lishi kerak")


def _parse_as_of(value):
    if value is None or value == "":
        return None, None
    try:
        return date.fromisoformat(str(value)[:10]), None
    except ValueError:
        return None, "as_of YYYY-MM-DD ko'rinishida bo'lishi kerak"


def _parse_text_fields(body: dict, fields: dict) -> Optional[str]:
    if "bank" in body:
        bank = body["bank"].strip() if isinstance(body["bank"], str) else ""
        if not 2 <= len(bank) <= 60:
            return "bank nomi 2–60 belgi bo'lishi kerak"
        fields["bank"] = bank
    if "kind" in body:
        if body["kind"] not in KINDS:
            return "kind deposit yoki credit bo'lishi kerak"
        fields["kind"] = body["kind"]
    if "note" in body:
        note = body["note"]
        if note is not None and (not isinstance(note, str) or len(note) > 300):
            return "note 300 belgidan oshmasin"
        fields["note"] = (note or "").strip() or None
    if "currency" in body:
        currency = str(body["currency"] or "").upper()
        if not re.fullmatch(r"[A-Z]{3}", currency):
            return "currency 3 harfli kod bo'lishi kerak (UZS)"
        fields["currency"] = currency
    if "active" in body:
        if not isinstance(body["active"], bool):
            return "active true yoki false bo'lishi kerak"
        fields["active"] = body["active"]
    return None


def parse_product(body, partial: bool) -> Tuple[Optional[dict], Optional[str]]:
    """(maydonlar, None) yoki (None, xato). partial=False — yaratish: bank, kind, rate majburiy."""
    if not isinstance(body, dict):
        return None, "JSON obyekt kerak"
    if not partial:
        missing = [key for key in ("bank", "kind", "rate") if key not in body]
        if missing:
            return None, f"Majburiy maydon: {', '.join(missing)}"
    fields: dict = {}
    problem = _parse_text_fields(body, fields)
    if problem:
        return None, problem
    parsers = {
        "rate": lambda v: _number(v, 0, 100, "rate"),
        "min_amount": lambda v: _optional_amount(v, "min_amount"),
        "max_amount": lambda v: _optional_amount(v, "max_amount"),
        "term_months": _parse_term,
        "as_of": _parse_as_of,
    }
    for key, parser in parsers.items():
        if key in body:
            value, problem = parser(body[key])
            if problem:
                return None, problem
            fields[key] = value
    return fields, None


def _amounts_ok(row: dict) -> bool:
    low, high = row.get("min_amount"), row.get("max_amount")
    return low is None or high is None or low <= high


# ── Ochiq endpoint ────────────────────────────────────────────────────────────

async def active_products(kind: str) -> list:
    hit = _cache.get(kind)
    if hit and time.monotonic() - hit[0] < CACHE_TTL:
        return hit[1]
    where = "active" + (" AND kind=$1" if kind else "")
    rows = await db.fetch(
        f"""SELECT {_PUBLIC_COLUMNS} FROM bank_products WHERE {where}
            ORDER BY kind, CASE WHEN kind='deposit' THEN -rate ELSE rate END, bank""",
        *([kind] if kind else []),
    )
    items = [dict(r) for r in rows]
    _cache[kind] = (time.monotonic(), items)
    return items


async def handle_public_products(request: web.Request) -> web.Response:
    kind = request.query.get("kind") or ""
    if kind and kind not in KINDS:
        return http.error("kind deposit yoki credit bo'lishi kerak", 400)
    try:
        items = await active_products(kind)
    except DBUnavailable:
        return http.error(DB_DOWN, 503)
    response = http.ok(items=items)
    response.headers["Cache-Control"] = "public, max-age=300"
    return response


# ── Admin ─────────────────────────────────────────────────────────────────────

def _product_id(request: web.Request) -> Optional[int]:
    raw = request.match_info.get("product_id", "")
    return int(raw) if raw.isdecimal() and 0 < int(raw) < 2 ** 62 else None


@require_admin
async def handle_admin_list(request: web.Request, principal) -> web.Response:
    rows = await db.fetch(
        f"SELECT {_PUBLIC_COLUMNS}, active, updated_by FROM bank_products ORDER BY kind, active DESC, bank, id"
    )
    return http.ok(items=[dict(r) for r in rows])


@require_admin
async def handle_admin_create(request: web.Request, principal) -> web.Response:
    fields, problem = parse_product(await http.read_json(request), partial=False)
    if problem:
        return http.error(problem, 400)
    if not _amounts_ok(fields):
        return http.error("min_amount max_amount dan katta bo'lmasligi kerak", 400)
    product_id = await db.fetchval(
        """INSERT INTO bank_products(bank, kind, rate, min_amount, max_amount, term_months, currency,
                                     note, as_of, active, updated_by, updated_at)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW()) RETURNING id""",
        fields["bank"], fields["kind"], fields["rate"], fields.get("min_amount"), fields.get("max_amount"),
        fields.get("term_months"), fields.get("currency", "UZS"), fields.get("note"),
        fields.get("as_of") or tashkent_today(), fields.get("active", True), principal.display[:120],
    )
    clear_cache()
    await audit.record(principal, "bank_product.create", str(product_id),
                       {"bank": fields["bank"], "kind": fields["kind"], "rate": float(fields["rate"])})
    return http.ok(id=product_id)


@require_admin
async def handle_admin_update(request: web.Request, principal) -> web.Response:
    product_id = _product_id(request)
    if product_id is None:
        return http.error("id noto'g'ri", 400)
    fields, problem = parse_product(await http.read_json(request), partial=True)
    if problem:
        return http.error(problem, 400)
    if not fields:
        return http.error("O'zgartiriladigan maydon yo'q", 400)
    current = await db.fetchrow("SELECT * FROM bank_products WHERE id=$1", product_id)
    if current is None:
        return http.error("Mahsulot topilmadi", 404)
    if not _amounts_ok({**dict(current), **fields}):
        return http.error("min_amount max_amount dan katta bo'lmasligi kerak", 400)
    # Ustun nomlari parse_product dagi oq ro'yxatdan — foydalanuvchi matni SQL ga kirmaydi
    columns = list(fields)
    assignments = ", ".join(f"{col}=${i + 2}" for i, col in enumerate(columns))
    await db.execute(
        f"UPDATE bank_products SET {assignments}, updated_by=${len(columns) + 2}, updated_at=NOW() WHERE id=$1",
        product_id, *[fields[c] for c in columns], principal.display[:120],
    )
    clear_cache()
    await audit.record(principal, "bank_product.update", str(product_id),
                       {"bank": current["bank"], "fields": {k: _audit_value(v) for k, v in fields.items()}})
    return http.ok()


def _audit_value(value):
    if isinstance(value, Decimal):
        return float(value)
    return value.isoformat() if isinstance(value, date) else value


@require_admin
async def handle_admin_delete(request: web.Request, principal) -> web.Response:
    product_id = _product_id(request)
    if product_id is None:
        return http.error("id noto'g'ri", 400)
    bank = await db.fetchval(
        "UPDATE bank_products SET active=FALSE, updated_by=$2, updated_at=NOW() WHERE id=$1 RETURNING bank",
        product_id, principal.display[:120],
    )
    if bank is None:
        return http.error("Mahsulot topilmadi", 404)
    clear_cache()
    await audit.record(principal, "bank_product.delete", str(product_id), {"bank": bank})
    return http.ok()


def register_routes(app: web.Application) -> None:
    app.router.add_get("/api/bank-products", handle_public_products)
    app.router.add_get("/api/admin/bank-products", handle_admin_list)
    app.router.add_post("/api/admin/bank-products", handle_admin_create)
    app.router.add_put(r"/api/admin/bank-products/{product_id}", handle_admin_update)
    app.router.add_delete(r"/api/admin/bank-products/{product_id}", handle_admin_delete)
