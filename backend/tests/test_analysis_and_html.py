"""AI signallari (qotirilgan qiymatlarsiz) va Telegram HTML xavfsizligi."""
from backend.ai_handler import derive_signals, spread_stats, trend_percent
from backend.alerts import format_alert_message, is_triggered
from telegram_bot.html_text import escape, sanitize_ai_html, to_plain_text

HISTORY = [
    {"date": "2026-11-08", "USD": 12000.0},
    {"date": "2026-11-10", "USD": 12010.0},
    {"date": "2026-11-17", "USD": 12120.0},
]


def test_trend_percent_uses_seven_day_window():
    assert trend_percent(HISTORY, None) == 0.916            # 12010 → 12120
    assert trend_percent(HISTORY, 12000.0) == -0.083        # jonli CBU kursi bilan
    assert trend_percent([], 12000.0) is None


def test_signals_follow_trend_not_hardcoded_levels():
    rising = derive_signals(0.9, 0.5)
    falling = derive_signals(-0.9, 0.5)
    flat = derive_signals(0.02, 0.5)
    assert rising["buy"].startswith("🟢") and rising["sell"].startswith("🔴")
    assert falling["sell"].startswith("🟢") and falling["buy"].startswith("🔴")
    assert flat["hold"].startswith("🟢")
    assert set(derive_signals(None, None)) == {"buy", "sell", "hold"}


def test_spread_stats():
    banks = [{"name": "A", "buy": 11990, "sell": 12070}, {"name": "B", "buy": 12000, "sell": 12090},
             {"name": "C", "buy": 0, "sell": 12050}]
    stats = spread_stats(banks, 12000.0)
    assert stats["avg_spread"] == 85.0
    assert stats["best_buy"]["name"] == "B"
    assert stats["best_sell"]["name"] == "C"


def test_sanitize_ai_html_keeps_only_b_and_i():
    text = "<b>Vaziyat:</b> kurs <i>o'sdi</i> <script>x</script> & 5 < 6 **muhim**"
    assert sanitize_ai_html(text) == (
        "<b>Vaziyat:</b> kurs <i>o'sdi</i> &lt;script&gt;x&lt;/script&gt; &amp; 5 &lt; 6 <b>muhim</b>"
    )


def test_sanitize_ai_html_strips_unbalanced_tags():
    assert sanitize_ai_html("<b>ochiq qoldi") == "ochiq qoldi"
    assert sanitize_ai_html("<b><i>x</b></i>") == "x"


def test_escape_and_plain_text():
    assert escape("Bank <A> & Co") == "Bank &lt;A&gt; &amp; Co"
    assert to_plain_text("<b>Sarlavha</b>\n\n\n**Matn** &amp; boshqa") == "Sarlavha\n\nMatn & boshqa"


def test_alert_trigger_and_message():
    alert = {"currency": "USD", "direction": "above", "threshold": 12500.0}
    assert is_triggered(alert, 12500.0)
    assert not is_triggered(alert, 12499.0)
    assert is_triggered({**alert, "direction": "below"}, 12000.0)
    assert not is_triggered(alert, None)
    message = format_alert_message(alert, 12510.0)
    assert "12 500.00 so'mdan oshdi" in message and "12 510.00" in message
