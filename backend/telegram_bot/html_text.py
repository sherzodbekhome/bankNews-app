"""
Telegram HTML xavfsizligi.

Kanal postlari parse_mode=HTML bilan yuboriladi. Bank nomidagi "<" yoki AI javobidagi
yopilmagan teg butun postni TelegramBadRequest bilan yiqitadi — shuning uchun:
  • tashqi matn (bank nomlari) har doim escape qilinadi;
  • AI javobidan faqat <b> va <i> qoldiriladi, juftligi buzuq bo'lsa teglar olib tashlanadi.
"""
import html
import re

_ALLOWED_TAGS = ("b", "i")
_MARKDOWN_BOLD = re.compile(r"\*\*(.+?)\*\*", re.DOTALL)
_ALLOWED_TAG = re.compile(r"</?(b|i)>")
_ANY_TAG = re.compile(r"<[^>]{1,40}>")


def escape(value) -> str:
    """Tashqi matnni HTML ichiga xavfsiz qo'yish uchun."""
    return html.escape(str(value), quote=False)


def _balanced(text: str) -> bool:
    stack = []
    for match in _ALLOWED_TAG.finditer(text):
        tag = match.group(0)
        name = match.group(1)
        if not tag.startswith("</"):
            stack.append(name)
        elif not stack or stack.pop() != name:
            return False
    return not stack


def sanitize_ai_html(text: str) -> str:
    """AI javobi: hammasi escape, keyin faqat <b>/<i> qaytariladi. Markdown **x** → <b>x</b>."""
    if not text:
        return ""
    safe = escape(text.strip())
    for tag in _ALLOWED_TAGS:
        safe = safe.replace(f"&lt;{tag}&gt;", f"<{tag}>").replace(f"&lt;/{tag}&gt;", f"</{tag}>")
    safe = _MARKDOWN_BOLD.sub(r"<b>\1</b>", safe)
    if not _balanced(safe):
        safe = _ALLOWED_TAG.sub("", safe)
    return safe


def to_plain_text(text: str) -> str:
    """Web API uchun: HTML va markdown belgilarsiz toza matn, paragraflar \\n bilan."""
    if not text:
        return ""
    plain = _ANY_TAG.sub("", text)
    plain = html.unescape(plain).replace("**", "")
    plain = re.sub(r"[ \t]+\n", "\n", plain)
    return re.sub(r"\n{3,}", "\n\n", plain).strip()
