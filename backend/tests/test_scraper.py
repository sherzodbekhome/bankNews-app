"""bank.uz parser (raqam ajratish) va fetch_banks.py tekshiruvlari."""
import pytest

from backend.bankuz_parser import merge_sides, parse_bankuz_html, parse_rate
from scripts import fetch_banks as fb


@pytest.mark.parametrize("raw, expected", [
    ("12 070.00 UZS", 12070),          # eski kod 70 qaytarardi (B4)
    ("11 990 so'm", 11990),
    ("12 070 so'm", 12070),       # bo'linmas bo'shliq
    ("12 070,00 so'm", 12070),    # ingichka bo'shliq + vergul kasr
    ("12,070.50", 12070.5),
    ("12.070,50", 12070.5),
    ("12070", 12070),
    ("145.54 so'm", 145.54),
    ("145,5", 145.5),
    ("1 USD = 12 070 so'm", 12070),    # birinchi kichik son (1) o'tkazib yuboriladi
])
def test_parse_rate(raw, expected):
    assert parse_rate(raw) == expected


@pytest.mark.parametrize("raw", ["", "so'm", "—", "5 so'm", "99 999 999 so'm"])
def test_parse_rate_rejects_garbage(raw):
    assert parse_rate(raw) is None


SAMPLE_HTML = """
<div id="best_USD">
  <div class="bc-inner-blocks-left">
    <div class="bc-inner-block-left-texts"><span class="medium-text">Bank &lt;A&gt;</span>
      <span class="medium-text green-date">12 000.00 UZS</span></div>
    <div class="bc-inner-block-left-texts"><span class="medium-text">Bank B</span>
      <span class="medium-text green-date">11 990 so'm</span></div>
  </div>
  <div class="bc-inner-blocks-right">
    <div class="bc-inner-block-left-texts"><span class="medium-text">Bank &lt;A&gt;</span>
      <span class="medium-text green-date">12 070.00 UZS</span></div>
  </div>
</div>
"""


def test_parse_bankuz_html_and_merge():
    parsed = parse_bankuz_html(SAMPLE_HTML)
    assert parsed["USD"]["buy"] == [("Bank <A>", 12000), ("Bank B", 11990)]
    assert parsed["USD"]["sell"] == [("Bank <A>", 12070)]
    merged = merge_sides(parsed["USD"]["buy"], parsed["USD"]["sell"])
    assert merged[0] == {"name": "Bank <A>", "buy": 12000, "sell": 12070, "spread": 70}
    assert merged[1] == {"name": "Bank B", "buy": 11990, "sell": 0, "spread": 0}


# ── Tekshiruv (validate) ──────────────────────────────────────────────────────

CBU = {"USD": 12000.0, "EUR": 13200.0, "RUB": 145.0}


def _banks(currency: str, buy: float, sell: float, count: int = 12) -> list:
    return [{"name": f"{currency} bank {i}", "buy": buy, "sell": sell, "spread": sell - buy}
            for i in range(count)]


def _good_data() -> dict:
    return {
        "USD": _banks("USD", 11980, 12070),
        "EUR": _banks("EUR", 13050, 13400),
        # Haqiqiy bank.uz holati: RUB sotib olish kursi CBU dan ancha past bo'ladi
        "RUB": _banks("RUB", 80, 150),
    }


def test_validate_accepts_realistic_data():
    cleaned, problems = fb.validate(_good_data(), CBU)
    assert problems == []
    assert {c: len(v) for c, v in cleaned.items()} == {"USD": 12, "EUR": 12, "RUB": 12}


def test_validate_rejects_thousands_separator_garbage():
    data = _good_data()
    data["USD"] = _banks("USD", 70, 70)          # "12 070" → 70 xatosi
    _, problems = fb.validate(data, CBU)
    assert any("USD" in p for p in problems)


def test_validate_requires_ten_banks_per_currency():
    data = _good_data()
    data["EUR"] = _banks("EUR", 13050, 13400, count=9)
    _, problems = fb.validate(data, CBU)
    assert problems == ["EUR: 9 ta to'g'ri bank (kamida 10 kerak)"]


def test_validate_requires_all_currencies():
    data = _good_data()
    del data["RUB"]
    _, problems = fb.validate(data, CBU)
    assert any(p.startswith("RUB:") for p in problems)
    assert fb.validate(None, CBU)[1]


def test_validate_drops_buy_greater_than_sell_rows():
    data = _good_data()
    data["USD"].append({"name": "Teskari bank", "buy": 12100, "sell": 12000, "spread": -100})
    cleaned, problems = fb.validate(data, CBU)
    assert problems == []
    assert all(b["name"] != "Teskari bank" for b in cleaned["USD"])


def test_validate_fails_when_too_many_rows_are_bad():
    data = _good_data()
    data["USD"] += [{"name": f"Yomon {i}", "buy": 120, "sell": 121, "spread": 1} for i in range(6)]
    _, problems = fb.validate(data, CBU)
    assert any("qator noto'g'ri" in p for p in problems)


def test_validate_market_level_must_be_within_ten_percent_of_cbu():
    data = _good_data()
    data["EUR"] = _banks("EUR", 14000, 14800)    # median sotish +12%
    _, problems = fb.validate(data, CBU)
    assert any("±10%" in p for p in problems)


# ── Tarix, metallar ───────────────────────────────────────────────────────────

def test_history_is_keyed_by_cbu_date():
    history = [{"date": "2026-11-16", "USD": 12010.0}]
    cbu = {"rates": {"USD": 12020.0, "EUR": 13200.0, "RUB": 145.0}, "date": fb.parse_cbu_date("17.11.2026")}
    updated = fb.update_history(history, cbu)
    assert updated[-1] == {"date": "2026-11-17", "USD": 12020.0, "EUR": 13200.0, "RUB": 145.0}
    # Shu kunning qayta ishga tushishi yangi qator qo'shmaydi
    assert len(fb.update_history(updated, cbu)) == 2
    assert fb.update_history(history, None) == history


def test_merge_metals_keeps_last_known_value():
    previous = {"XAU": {"usd": 3800.0, "change": 0.1}, "XAG": {"usd": 45.0, "change": 0.2}}
    merged = fb.merge_metals(previous, {"XAU": {"usd": 3900.0, "change": 2.6}})
    assert merged == {"XAU": {"usd": 3900.0, "change": 2.6}, "XAG": {"usd": 45.0, "change": 0.2}}


def test_parse_yahoo_chart():
    payload = {"chart": {"result": [{"meta": {"regularMarketPrice": 3900.0, "chartPreviousClose": 3800.0}}]}}
    assert fb.parse_yahoo_chart(payload) == (3900.0, 2.63)
    assert fb.parse_yahoo_chart({"chart": {"result": None}}) is None
