"""
GitHub Actions (update-banks.yml) ishga tushiradi: `cd backend && python scripts/fetch_banks.py`.

bank.uz kurslari + CBU rasmiy kursi + metallar (Yahoo Finance) → backend/banks_data.json.
Frontend shu faylni o'qiydi, shuning uchun YOZISHDAN OLDIN tekshiramiz:
  • USD, EUR, RUB — har birida kamida 10 ta to'g'ri bank;
  • har bir qator: buy ≤ sell va CBU ga nisbatan aqlga sig'adigan oraliqda (aks holda tashlanadi);
  • bozor darajasi (sotish kurslari medianasi) CBU dan ±10% ichida — parser xatosini ushlaydi.
    Har bir qatorga ±10% qo'llab bo'lmaydi: bank.uz da RUB sotib olish kursi haqiqatan 30–120
    (CBU 145) bo'ladi va bunday qat'iy qoida har kuni ishni to'xtatardi;
  • tashlangan qatorlar 25% dan oshsa — parser buzilgan deb hisoblanadi.
Tekshiruvdan o'tmasa: exit 1, eski fayl o'zgarmaydi (frontend buzuq ma'lumot ko'rmaydi).
"""
import asyncio
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from statistics import median
from typing import Dict, List, Optional, Tuple

import aiohttp

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from backend.bankuz_parser import merge_sides, parse_bankuz_html  # noqa: E402

DATA_FILE = BACKEND_DIR / "banks_data.json"
BANKUZ_URL = "https://bank.uz/uz/currency"
CBU_URL = "https://cbu.uz/uz/arkhiv-kursov-valyut/json/"
YAHOO_URL = "https://{host}.finance.yahoo.com/v8/finance/chart/{symbol}?range=1d&interval=1d"
YAHOO_HOSTS = ("query1", "query2", "query1")
YAHOO_HEADERS = {"User-Agent": "Mozilla/5.0", "Accept": "*/*"}
USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)

REQUIRED_CURRENCIES = ("USD", "EUR", "RUB")
MIN_BANKS = 10
MAX_DEVIATION = 0.10          # bozor darajasi (sotish medianasi) CBU dan ±10%
MAX_BAD_SHARE = 0.25
# Bitta qator uchun CBU ga nisbatan chegaralar (ko'paytuvchi)
BUY_BAND = (0.15, 1.10)
SELL_BAND = (0.90, 1.50)
HISTORY_DAYS = 30

# metall → (Yahoo fyuchers belgisi, minimal, maksimal narx $/oz) — aqlga sig'maydigan narx yozilmaydi
METALS = {
    "XAU": ("GC=F", 1000, 20000),
    "XAG": ("SI=F", 5, 500),
    "XPT": ("PL=F", 300, 10000),
    "XPD": ("PA=F", 300, 10000),
}


def log(message: str) -> None:
    print(message, file=sys.stderr)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# ── Tarmoq ────────────────────────────────────────────────────────────────────

def _session() -> aiohttp.ClientSession:
    return aiohttp.ClientSession(
        headers={"User-Agent": USER_AGENT}, timeout=aiohttp.ClientTimeout(total=20, connect=10)
    )


async def fetch_banks() -> Optional[Dict[str, List[dict]]]:
    headers = {"Accept": "text/html,application/xhtml+xml", "Accept-Language": "uz,en;q=0.5"}
    async with _session() as session:
        async with session.get(BANKUZ_URL, headers=headers) as r:
            if r.status != 200:
                log(f"ERROR: bank.uz status {r.status}")
                return None
            html = await r.text(encoding="utf-8", errors="replace")
    parsed = parse_bankuz_html(html)
    return {ccy: merge_sides(sides["buy"], sides["sell"]) for ccy, sides in parsed.items()}


def parse_cbu_date(raw: str) -> Optional[str]:
    """CBU 'Date' maydoni ('17.11.2026') → '2026-11-17'."""
    try:
        return datetime.strptime((raw or "").strip(), "%d.%m.%Y").date().isoformat()
    except ValueError:
        return None


async def fetch_cbu() -> Optional[dict]:
    """{"rates": {USD, EUR, RUB}, "date": "YYYY-MM-DD"} — CBU kursi amal qiladigan sana bilan."""
    async with _session() as session:
        async with session.get(CBU_URL, headers={"Accept": "application/json"}) as r:
            if r.status != 200:
                log(f"WARN: CBU status {r.status}")
                return None
            data = await r.json(content_type=None)
    rates, dates = {}, set()
    for item in data or []:
        ccy = (item.get("Ccy") or "").strip()
        if ccy in REQUIRED_CURRENCIES:
            try:
                rates[ccy] = round(float(item["Rate"]), 2)
                dates.add(parse_cbu_date(item.get("Date", "")))
            except (KeyError, TypeError, ValueError):
                continue
    dates.discard(None)
    if not rates:
        return None
    return {"rates": rates, "date": max(dates) if dates else None}


def parse_yahoo_chart(payload: dict) -> Optional[Tuple[float, float]]:
    """Yahoo v8 chart → (narx, kunlik o'zgarish %)."""
    try:
        meta = payload["chart"]["result"][0]["meta"]
        price = float(meta["regularMarketPrice"])
        previous = float(meta.get("chartPreviousClose") or meta.get("previousClose") or 0)
    except (KeyError, IndexError, TypeError, ValueError):
        return None
    change = round((price - previous) / previous * 100, 2) if previous else 0.0
    return round(price, 2), change


async def _yahoo_chart(session: aiohttp.ClientSession, symbol: str) -> Optional[dict]:
    # Yahoo ba'zi brauzer User-Agent'lariga 429 qaytaradi — oddiy UA va ikkinchi host bilan qayta urinamiz
    for attempt, host in enumerate(YAHOO_HOSTS):
        if attempt:
            await asyncio.sleep(2)
        try:
            async with session.get(YAHOO_URL.format(host=host, symbol=symbol), headers=YAHOO_HEADERS) as r:
                if r.status == 200:
                    return await r.json(content_type=None)
                log(f"WARN: Yahoo {symbol} ({host}) status {r.status}")
        except Exception as e:
            log(f"WARN: Yahoo {symbol} ({host}) xatosi: {type(e).__name__}")
    return None


async def fetch_metal(session: aiohttp.ClientSession, code: str) -> Optional[dict]:
    symbol, low, high = METALS[code]
    payload = await _yahoo_chart(session, symbol)
    parsed = parse_yahoo_chart(payload) if payload else None
    if not parsed or not (low < parsed[0] < high):
        log(f"WARN: {code} narxi shubhali yoki yo'q: {parsed}")
        return None
    return {"usd": parsed[0], "change": parsed[1]}


async def fetch_metals() -> Dict[str, dict]:
    async with _session() as session:
        results = await asyncio.gather(*(fetch_metal(session, code) for code in METALS))
    return {code: value for code, value in zip(METALS, results) if value}


# ── Tekshiruv ─────────────────────────────────────────────────────────────────

def row_problem(bank: dict, reference: Optional[float]) -> Optional[str]:
    """
    Bitta bank qatori. Chegaralar keng, chunki bank.uz da haqiqatan ham RUB sotib olish
    kursi 30–120 (CBU 145) va sotish +25% gacha uchraydi. Parser xatosi (12 070 → 70)
    esa bu chegaralarga sig'maydi.
    """
    buy, sell = bank.get("buy") or 0, bank.get("sell") or 0
    if not buy and not sell:
        return "kurs yo'q"
    if buy and sell and buy > sell:
        return f"buy {buy} > sell {sell}"
    if reference:
        if buy and not (BUY_BAND[0] * reference <= buy <= BUY_BAND[1] * reference):
            return f"buy {buy} CBU ({reference}) ga nisbatan aqlga sig'maydi"
        if sell and not (SELL_BAND[0] * reference <= sell <= SELL_BAND[1] * reference):
            return f"sell {sell} CBU ({reference}) ga nisbatan aqlga sig'maydi"
    return None


def market_problem(currency: str, rows: List[dict], cbu: dict) -> Optional[str]:
    """Bozor darajasi (sotish kurslari medianasi) CBU dan ±10% ichida bo'lishi shart."""
    reference = cbu.get(currency)
    sells = [b["sell"] for b in rows if b.get("sell")]
    if not reference or not sells:
        return None
    level = median(sells)
    if abs(level / reference - 1) > MAX_DEVIATION:
        return f"{currency}: sotish medianasi {level} CBU ({reference}) dan ±10% tashqarida"
    return None


def _reference(currency: str, banks: List[dict], cbu: dict) -> Optional[float]:
    # CBU umuman bo'lmasa — sotish kurslari medianasi (bitta g'alati qator mezonni buzmaydi)
    if cbu.get(currency):
        return float(cbu[currency])
    sells = [b["sell"] for b in banks if b.get("sell")]
    return median(sells) if sells else None


def validate(banks: Optional[Dict[str, List[dict]]], cbu: dict) -> Tuple[Dict[str, List[dict]], List[str]]:
    """(tozalangan ma'lumot, muammolar ro'yxati). Muammo bo'lsa fayl yozilmaydi."""
    if not banks:
        return {}, ["bank.uz dan ma'lumot olinmadi"]
    cleaned, problems = {}, []
    for currency, rows in banks.items():
        reference = _reference(currency, rows, cbu)
        good = []
        for bank in rows:
            problem = row_problem(bank, reference)
            if problem:
                log(f"WARN: {currency} {bank.get('name')}: {problem} — tashlandi")
            else:
                good.append(bank)
        cleaned[currency] = good
        if rows and (len(rows) - len(good)) / len(rows) > MAX_BAD_SHARE:
            problems.append(f"{currency}: {len(rows) - len(good)}/{len(rows)} qator noto'g'ri")
        market = market_problem(currency, good, cbu)
        if market:
            problems.append(market)
    for currency in REQUIRED_CURRENCIES:
        count = len(cleaned.get(currency, []))
        if count < MIN_BANKS:
            problems.append(f"{currency}: {count} ta to'g'ri bank (kamida {MIN_BANKS} kerak)")
    return cleaned, problems


# ── Fayl ──────────────────────────────────────────────────────────────────────

def load_previous() -> dict:
    try:
        data = json.loads(DATA_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def update_history(history: List[dict], cbu: Optional[dict]) -> List[dict]:
    """Tarix CBU kursi amal qiladigan sana (CBU 'Date') bo'yicha — ishga tushgan kun bo'yicha emas."""
    if not cbu or not cbu.get("date"):
        return history
    entry = {"date": cbu["date"], **{c: cbu["rates"][c] for c in REQUIRED_CURRENCIES if c in cbu["rates"]}}
    merged = [h for h in history if h.get("date") != entry["date"]] + [entry]
    merged.sort(key=lambda h: h.get("date", ""))
    return merged[-HISTORY_DAYS:]


def merge_metals(previous: dict, fresh: Dict[str, dict]) -> Dict[str, dict]:
    """Olinmagan metall uchun oxirgi ma'lum qiymat qoladi."""
    merged = {code: value for code, value in (previous or {}).items() if code in METALS}
    merged.update(fresh)
    return {code: merged[code] for code in METALS if code in merged}


def build_output(previous: dict, banks: dict, cbu_rates: dict, history: list, metals: dict,
                 metals_fresh: bool) -> dict:
    now = utc_now_iso()
    output = {
        "ok": True,
        "data": banks,
        "cbu": cbu_rates,
        "source": "bank.uz",
        "updated": now,
        "history": history,
        "metals": metals,
    }
    metals_updated = now if metals_fresh else previous.get("metals_updated")
    if metals_updated:
        output["metals_updated"] = metals_updated
    return output


def write_atomic(data: dict) -> None:
    # Avval vaqtinchalik faylga, keyin almashtirish — yarim yozilgan JSON hech qachon qolmaydi
    tmp = DATA_FILE.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, DATA_FILE)


async def run() -> int:
    previous = load_previous()
    banks, cbu, metals = await asyncio.gather(fetch_banks(), fetch_cbu(), fetch_metals(),
                                              return_exceptions=True)
    for name, value in (("bank.uz", banks), ("CBU", cbu), ("metallar", metals)):
        if isinstance(value, Exception):
            log(f"WARN: {name} xatosi: {type(value).__name__}")
    banks = None if isinstance(banks, Exception) else banks
    cbu = None if isinstance(cbu, Exception) else cbu
    metals = {} if isinstance(metals, Exception) else metals

    cbu_rates = (cbu or {}).get("rates") or previous.get("cbu") or {}
    if not cbu:
        log("WARN: CBU olinmadi — oldingi cbu qiymati ishlatiladi")

    cleaned, problems = validate(banks, cbu_rates)
    if problems:
        for problem in problems:
            log(f"FAILED: {problem}")
        log("banks_data.json o'zgartirilmadi")
        return 1

    output = build_output(
        previous, cleaned, cbu_rates,
        update_history(previous.get("history") or [], cbu),
        merge_metals(previous.get("metals") or {}, metals),
        metals_fresh=bool(metals),
    )
    write_atomic(output)
    counts = ", ".join(f"{c}: {len(v)}" for c, v in cleaned.items())
    metal_codes = ", ".join(output["metals"]) or "yo'q"
    print(f"banks_data.json yangilandi — {counts}; metallar: {metal_codes}; "
          f"tarix: {len(output['history'])} kun")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(run()))
