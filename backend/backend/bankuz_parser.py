"""
bank.uz /currency sahifasini tahlil qilish (parser).

Bitta joyda: API (BankUzHandler) ham, GitHub Actions skripti (scripts/fetch_banks.py) ham
shu funksiyalardan foydalanadi — natija bir xil bo'lishi uchun.
Faqat standart kutubxona + BeautifulSoup (skript minimal paketlar bilan ishlaydi).
"""
import re
from typing import Dict, List, Optional, Tuple

CURRENCY_SECTIONS = (("best_USD", "USD"), ("best_EUR", "EUR"), ("best_RUB", "RUB"))

# Kurs uchun aqlga sig'adigan chegara; aniq tekshiruv CBU bilan solishtirishda
MIN_RATE = 10
MAX_RATE = 1_000_000

# Raqam + ichidagi bo'shliqlar (oddiy, NBSP, ingichka), apostrof, nuqta va vergul
_SEPARATORS = "\\s\u00a0\u202f\u2009'\u2019"
_NUMBER = re.compile(rf"\d[\d{_SEPARATORS}.,]*")
_SPACES = re.compile(rf"[{_SEPARATORS}]")


def _normalize_number(token: str) -> Optional[float]:
    """'12070.00', '12,070.00', '12.070,5', '12070' → float. Ming ajratgichlarni olib tashlaydi."""
    token = token.rstrip(".,")
    if not token:
        return None
    if "," in token and "." in token:
        # Ikkalasi bo'lsa — eng o'ngdagisi kasr ajratgichi
        decimal = "." if token.rfind(".") > token.rfind(",") else ","
        thousands = "," if decimal == "." else "."
        token = token.replace(thousands, "").replace(decimal, ".")
    else:
        sep = "," if "," in token else ("." if "." in token else "")
        if sep:
            parts = token.split(sep)
            # Bitta ajratgich va undan keyin 3 ta raqam emas — bu kasr qismi (145.54, 12070,5)
            if len(parts) == 2 and len(parts[1]) != 3:
                token = parts[0] + "." + parts[1]
            else:
                token = token.replace(sep, "")
    try:
        return float(token)
    except ValueError:
        return None


def parse_rate(raw: str) -> Optional[float]:
    """
    Matndan kursni ajratadi: "12 070.00 UZS" → 12070, "11 990 so'm" → 11990, "145,54" → 145.54.
    Eski kod "12 070.00 UZS" ni 70 deb o'qirdi (ming ajratgich bo'yicha bo'linib ketardi).
    """
    if not raw:
        return None
    for match in _NUMBER.finditer(raw):
        value = _normalize_number(_SPACES.sub("", match.group(0)))
        if value is not None and MIN_RATE <= value <= MAX_RATE:
            return int(value) if value == int(value) else round(value, 2)
    return None


def _extract_side(column) -> List[Tuple[str, float]]:
    """Bitta ustun (sotib olish yoki sotish) dan [(bank nomi, kurs)] ro'yxati."""
    result = []
    if not column:
        return result
    for block in column.find_all("div", class_="bc-inner-block-left-texts"):
        name_el = block.find("span", class_="medium-text")
        rate_el = block.find("span", class_="green-date")
        if not name_el or not rate_el:
            continue
        name = " ".join(name_el.get_text(" ", strip=True).split())
        rate = parse_rate(rate_el.get_text(" ", strip=True))
        if name and rate:
            result.append((name, rate))
    return result


def parse_bankuz_html(html: str) -> Dict[str, Dict[str, List[Tuple[str, float]]]]:
    """{"USD": {"buy": [(nom, kurs)], "sell": [...]}, ...} — topilmagan bo'limlar tushib qoladi."""
    from bs4 import BeautifulSoup  # og'ir import faqat kerak bo'lganda

    soup = BeautifulSoup(html, "lxml")
    parsed = {}
    for section_id, currency in CURRENCY_SECTIONS:
        section = soup.find(id=section_id)
        if not section:
            continue
        parsed[currency] = {
            "buy": _extract_side(section.find("div", class_="bc-inner-blocks-left")),
            "sell": _extract_side(section.find("div", class_="bc-inner-blocks-right")),
        }
    return parsed


def merge_sides(buys: List[Tuple[str, float]], sells: List[Tuple[str, float]]) -> List[dict]:
    """Sotib olish va sotish ro'yxatlarini bank nomi bo'yicha birlashtiradi (frontend formati)."""
    buy_map, sell_map = dict(buys), dict(sells)
    banks = []
    for name in set(buy_map) | set(sell_map):
        buy, sell = buy_map.get(name, 0), sell_map.get(name, 0)
        if buy or sell:
            spread = round(sell - buy, 2) if buy and sell else 0
            banks.append({"name": name, "buy": buy, "sell": sell, "spread": spread})
    # Barqaror tartib: avval eng yuqori xarid, keyin nom (fayl diff'i keraksiz o'zgarmasin)
    return sorted(banks, key=lambda b: (-b["buy"], b["name"]))


def to_legacy(parsed: dict) -> dict:
    """Bot formatterlari kutadigan eski ko'rinish: {"buying_usd": [(nom, kurs)], ...}."""
    legacy = {}
    for currency, sides in parsed.items():
        legacy[f"buying_{currency.lower()}"] = list(sides.get("buy", []))
        legacy[f"selling_{currency.lower()}"] = list(sides.get("sell", []))
    return legacy
