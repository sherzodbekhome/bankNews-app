"""
Gemini AI orqali moliyaviy bozor tahlili.

  • analyze_currency / analyze_crypto_metals — kanal postlari uchun (<b>/<i> ruxsat,
    natija baribir html_text.sanitize_ai_html dan o'tadi)
  • analyze_web — /api/ai/analyze uchun oddiy matn (HTML yo'q)
Model: env GEMINI_MODEL (standart gemini-2.5-flash). Kalitlar: GEMINI_API_KEYS (rotatsiya).
"""
import asyncio
import logging
from datetime import datetime
from typing import Dict, Optional

from core.config import GEMINI_API_KEYS, GEMINI_MODEL

logger = logging.getLogger(__name__)

try:
    from google import genai
    GEMINI_AVAILABLE = True
except ImportError:
    genai = None
    GEMINI_AVAILABLE = False
    logger.warning("google-genai moduli o'rnatilmagan: pip install google-genai")

_PERSONA = (
    "Sen O'zbekiston moliya bozorini yaxshi biladigan tajribali moliyaviy tahlilchisan. "
    "Odamlarga oddiy, amaliy va foydali maslahat berasan. "
    "Ortiqcha akademik tushuntirish yo'q — faqat muhim narsalar."
)


def _num(value) -> float:
    """Raqam yoki {"price": ...} ko'rinishidagi qiymatni float ga aylantiradi (eski TypeError sababi)."""
    if isinstance(value, dict):
        value = value.get("price", value.get("rate", 0))
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


class AIAnalyzer:
    """
    Gemini API kalit rotatsiyasi: bir kalit 429 (quota) qaytarsa keyingisiga o'tadi.
    Barcha kalitlar tugasa — None (chaqiruvchi ma'lumotga asoslangan zaxira matn ishlatadi).
    """

    def __init__(self, keys=None, model: str = GEMINI_MODEL):
        self._keys = list(GEMINI_API_KEYS if keys is None else keys)
        self._model = model
        self._idx = 0
        self._clients: Dict[str, object] = {}
        self._build_clients()

    def _build_clients(self):
        if not GEMINI_AVAILABLE:
            return
        for key in self._keys:
            if key and key not in self._clients:
                try:
                    self._clients[key] = genai.Client(api_key=key)
                except Exception as e:
                    logger.warning("Gemini client yaratishda xato: %s", type(e).__name__)

    @property
    def enabled(self) -> bool:
        return bool(self._clients)

    @property
    def client(self):
        if not self._keys:
            return None
        return self._clients.get(self._keys[self._idx % len(self._keys)])

    def _next_key(self):
        if len(self._keys) > 1:
            self._idx = (self._idx + 1) % len(self._keys)
            logger.warning("Gemini kalit rotatsiyasi: %s/%s", self._idx + 1, len(self._keys))

    async def _ask(self, prompt: str) -> Optional[str]:
        if not self.enabled:
            return None
        loop = asyncio.get_running_loop()
        for _ in range(len(self._keys)):
            client = self.client
            if not client:
                self._next_key()
                continue
            try:
                # SDK sinxron — event loop'ni to'smaslik uchun executor
                response = await loop.run_in_executor(
                    None, lambda c=client: c.models.generate_content(model=self._model, contents=prompt)
                )
                return (getattr(response, "text", None) or "").strip() or None
            except Exception as e:
                msg = str(e)
                if "429" in msg or "RESOURCE_EXHAUSTED" in msg or "quota" in msg.lower():
                    logger.warning("Gemini 429 — kalit %s tugadi, keyingisiga o'tish", self._idx + 1)
                    self._next_key()
                    continue
                logger.error("Gemini API xatosi: %s", type(e).__name__)
                return None
        logger.error("Barcha Gemini kalitlari quota tugagan")
        return None

    # ── Kanal postlari ────────────────────────────────────────────────────────

    async def analyze_currency(self, currency_data: dict, bank_data: dict = None) -> Optional[str]:
        """Valyuta + bank kurslari tahlili — 09:35 va 12:10 postlari uchun."""
        if not self.enabled:
            return None
        usd = _num(currency_data.get("USD"))
        eur = _num(currency_data.get("EUR"))
        rub = _num(currency_data.get("RUB"))
        diff_usd = _num(currency_data.get("diff_usd"))
        arrow = "ko'tarildi" if diff_usd > 0 else ("tushdi" if diff_usd < 0 else "o'zgarmadi")
        cbu_diff = f"CBU rasmiy kurs kechagiga nisbatan {arrow} ({diff_usd:+.2f} so'm)"

        bank_block = ""
        if bank_data:
            buying = sorted(bank_data.get("buying_usd", []), key=lambda x: x[1], reverse=True)
            selling = sorted(bank_data.get("selling_usd", []), key=lambda x: x[1])
            if buying and selling:
                top = buying[:5]
                bank_block = (
                    f"Eng yuqori xarid narxi:  {buying[0][0]} — {buying[0][1]:,.0f} so'm\n"
                    f"Eng qulay sotish narxi: {selling[0][0]} — {selling[0][1]:,.0f} so'm\n"
                    f"Bank spread (farq): {selling[0][1] - buying[0][1]:,.0f} so'm\n"
                    f"Top-5 xarid o'rtachasi: {sum(r for _, r in top) / len(top):,.0f} so'm"
                ).replace(",", " ")

        prompt = f"""{_PERSONA}
Telegram post uchun faqat <b> va <i> HTML teglarini ishlatishing mumkin.

=== BUGUNGI BOZOR ({datetime.now().strftime('%d.%m.%Y %H:%M')}) ===

CBU RASMIY KURS:
  USD = {usd:,.2f} so'm
  EUR = {eur:,.2f} so'm
  RUB = {rub:,.4f} so'm
  {cbu_diff}

TIJORAT BANKLAR:
{bank_block or "  Bank ma'lumotlari mavjud emas"}

=== JAVOB FORMATI ===

<b>📊 Bugungi vaziyat:</b>
USD kursi qanday o'zgargani, CBU kursi va kechagi farq.

<b>🏦 Eng foydali bank:</b>
Dollar sotib olish va sotish uchun eng foydali banklar va kurslar.

<b>💡 Bugungi maslahat:</b>
Kurs tendensiyasi va spread haqida amaliy maslahat.

QOIDALAR:
- Sarlavhadan keyin yangi qatordan yoz, bo'limlar orasida bo'sh qator
- Faqat yuqoridagi haqiqiy raqamlardan foydalan, o'ylab topma
- HTML: faqat <b> sarlavhalarda; boshqa teg ishlatma
- Emoji me'yorida"""
        return await self._ask(prompt)

    async def analyze_crypto_metals(self, crypto_data: dict, metals_data: dict) -> Optional[str]:
        """Kripto + metallar tahlili — 18:00 posti uchun."""
        if not self.enabled:
            return None
        btc, eth = _num(crypto_data.get("BTC")), _num(crypto_data.get("ETH"))
        sol, ton = _num(crypto_data.get("SOL")), _num(crypto_data.get("TON"))
        gold, silver = _num(metals_data.get("Gold")), _num(metals_data.get("Silver"))

        prompt = f"""{_PERSONA}
Telegram post uchun faqat <b> va <i> HTML teglarini ishlatishing mumkin.

=== BUGUNGI BOZOR ({datetime.now().strftime('%d.%m.%Y %H:%M')}) ===

KRIPTOVALYUTALAR:
  BTC = ${btc:,.0f}
  ETH = ${eth:,.0f}
  SOL = ${sol:,.0f}
  TON = ${ton:,.2f}

QIMMATBAHO METALLAR:
  Oltin  = ${gold:,.2f}/oz
  Kumush = ${silver:,.2f}/oz

=== JAVOB FORMATI ===

<b>₿ Kripto holati:</b>
BTC va umumiy kripto bozori haqida 1-2 qator.

<b>🥇 Oltin signali:</b>
Oltin narxi haqida 1-2 qator.

<b>💡 Bugungi tavsiya:</b>
Eng muhim amaliy maslahat 1-2 qator.

QOIDALAR: Sarlavhadan keyin yangi qatordan yoz. Faqat berilgan raqamlar. HTML: faqat <b>."""
        return await self._ask(prompt)

    # ── Web (/api/ai/analyze) ─────────────────────────────────────────────────

    async def analyze_web(self, market_summary: str) -> Optional[str]:
        """Oddiy matn: HTML yo'q, paragraflar bo'sh qator bilan ajratilgan."""
        if not self.enabled:
            return None
        prompt = f"""{_PERSONA}

Quyidagi haqiqiy ma'lumotlar asosida O'zbekistondagi oddiy foydalanuvchi uchun
qisqa bozor tahlili yoz (3 ta qisqa paragraf: vaziyat, eng foydali banklar, maslahat).

{market_summary}

QOIDALAR:
- Faqat oddiy matn: HTML, markdown, yulduzcha (*) va jadval ISHLATMA
- Paragraflar orasida bitta bo'sh qator
- Faqat berilgan raqamlardan foydalan, o'ylab topma
- Moliyaviy maslahat emas, ma'lumot ekanini yodda tut"""
        return await self._ask(prompt)


_analyzer: Optional[AIAnalyzer] = None
_analyzer_config: Optional[tuple] = None


def current_ai_config() -> tuple:
    """
    (kalitlar, model) — admin panel sozlamalaridan (DB → env → standart).
    ai_enabled o'chiq bo'lsa kalitlar bo'sh: analyzer "o'chiq" va chaqiruvchilar zaxira matn ishlatadi.
    """
    from core.settings import settings, split_csv

    model = settings.get("gemini_model") or GEMINI_MODEL
    if not settings.get("ai_enabled"):
        return (), model
    return tuple(split_csv(settings.get("gemini_api_key"))), model


def get_ai_analyzer() -> AIAnalyzer:
    """Sozlama (kalit/model/yoqilgan) o'zgarsa analyzer qayta yaratiladi — server restartisiz."""
    global _analyzer, _analyzer_config
    wanted = current_ai_config()
    if _analyzer is None or wanted != _analyzer_config:
        keys, model = wanted
        _analyzer = AIAnalyzer(keys=list(keys), model=model)
        _analyzer_config = wanted
    return _analyzer
