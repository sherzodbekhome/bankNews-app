"""
Kanal postlari uchun kripto va metallar matnini formatlash.
USD→UZS kursi faqat parametr orqali (CBU) keladi: qotirilgan taxminiy kurs bilan
noto'g'ri so'm narxini ko'rsatgandan ko'ra, so'mdagi qismni umuman chiqarmaymiz.
"""
from datetime import datetime
from typing import Dict, Optional

TROY_OZ_TO_G = 31.1035


def _spaced(value: str) -> str:
    # 12,345 → 12 345 (o'zbekcha ko'rinish)
    return value.replace(",", " ")


class MessageFormatter:
    """Xabarlarni chiroyli formatda yaratish"""

    @staticmethod
    def format_metals_section(metals: Dict[str, float], usd_rate: Optional[float] = None) -> str:
        """Qimmatbaho metallar: dollarda va (kurs bo'lsa) so'mda."""
        if not metals:
            return "❌ Metallar narxi ma'lumoti mavjud emas"

        gold_oz = metals.get("Gold", 0)
        silver_oz = metals.get("Silver", 0)
        gold_g = gold_oz / TROY_OZ_TO_G
        silver_g = silver_oz / TROY_OZ_TO_G

        message = "💰 <b>Qimmatbaho metallar | Драгоценные металлы</b>\n\n"
        message += "💵 <b>Dolarda | В долларах:</b>\n"
        message += _spaced(f"🥇 Oltin | Золото: <b>${gold_oz:,.2f}/oz</b>  |  <b>${gold_g:.2f}/g</b>\n")
        if silver_oz > 0:
            message += _spaced(f"🥈 Kumush | Серебро: <b>${silver_oz:,.2f}/oz</b>  |  <b>${silver_g:.3f}/g</b>\n")

        if not usd_rate or usd_rate <= 0:
            return message

        message += "\n🇺🇿 <b>So'mda | В сумах:</b>\n"
        message += _spaced(
            f"🥇 Oltin | Золото: <b>{int(gold_oz * usd_rate):,} so'm/oz</b>  |  "
            f"<b>{int(gold_g * usd_rate):,} so'm/g</b>\n"
        )
        if silver_oz > 0:
            message += _spaced(
                f"🥈 Kumush | Серебро: <b>{int(silver_oz * usd_rate):,} so'm/oz</b>  |  "
                f"<b>{int(silver_g * usd_rate):,} so'm/g</b>\n"
            )
        return message

    @staticmethod
    def format_crypto_post(crypto: Dict[str, float], usd_rate: Optional[float] = None) -> str:
        """Kriptovalyuta kurslari | Курсы криптовалют DD.MM.YYYY"""
        if not crypto:
            return "❌ Kriptovalyuta ma'lumoti mavjud emas"

        date_str = datetime.now().strftime("%d.%m.%Y")
        message = f"Kriptovalyuta kurslari | Курсы криптовалют {date_str}\n\n"

        message += "💵 <b>Dolarda | В долларах:</b>\n"
        message += "— USDT — $1.00\n"
        for ticker, fmt in (("BTC", ",.0f"), ("ETH", ",.0f"), ("SOL", ",.0f"), ("TON", ",.2f")):
            if ticker in crypto:
                message += _spaced(f"— {ticker} — ${crypto[ticker]:{fmt}}\n")

        if not usd_rate or usd_rate <= 0:
            return message

        message += "\n🇺🇿 <b>So'mda | В сумах:</b>\n"
        message += _spaced(f"— USDT — {int(usd_rate):,} so'm\n")
        for ticker in ("BTC", "ETH", "SOL", "TON"):
            if ticker in crypto:
                message += _spaced(f"— {ticker} — {int(crypto[ticker] * usd_rate):,} so'm\n")
        return message
