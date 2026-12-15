"""
Bot marshrutlash (B5, B6) va webhook secret_token (B3) — tarmoqsiz, yozib oluvchi soxta sessiya bilan.
"""
from datetime import datetime

import pytest
from aiogram import Bot
from aiogram.client.session.base import BaseSession
from aiogram.methods import EditMessageText, SendMessage
from aiogram.types import Chat, Message, Update, User

from tests.conftest import FAKE_BOT_TOKEN


class RecordingSession(BaseSession):
    """Telegram'ga bormaydi — chaqirilgan metodlarni yozib oladi."""

    def __init__(self):
        super().__init__()
        self.calls = []

    async def make_request(self, bot, method, timeout=None):
        self.calls.append(method)
        if isinstance(method, SendMessage):
            message = Message(message_id=len(self.calls), date=datetime.now(),
                              chat=Chat(id=method.chat_id, type="private"), text=method.text)
            return message.as_(bot)
        return True

    async def stream_content(self, *args, **kwargs):  # pragma: no cover
        raise NotImplementedError

    async def close(self):
        pass


SAMPLE = {"USD": {"buy": [("Bank A", 12000), ("Bank B", 11990)], "sell": [("Bank A", 12070)]}}


@pytest.fixture
def bot_and_dp(fake_config, monkeypatch):
    from backend.api_handlers import BankUzHandler
    from core.database import db
    from telegram_bot.bot import build_dispatcher

    async def fake_parsed():
        return SAMPLE

    tracked = []

    async def fake_track(**kwargs):
        tracked.append(kwargs)

    monkeypatch.setattr(BankUzHandler, "get_parsed", staticmethod(fake_parsed))
    monkeypatch.setattr(db, "add_or_update_user", fake_track)
    session = RecordingSession()
    bot = Bot(token=FAKE_BOT_TOKEN, session=session)
    return bot, build_dispatcher(bot), session, tracked


def _message_update(text: str, user_id: int = 5) -> Update:
    user = User(id=user_id, is_bot=False, first_name="Test", language_code="ru")
    return Update(update_id=1, message=Message(
        message_id=10, date=datetime.now(), chat=Chat(id=user_id, type="private"), from_user=user, text=text,
    ))


async def test_banklar_command_reaches_its_router(bot_and_dp):
    bot, dp, session, tracked = bot_and_dp
    await dp.feed_update(bot, _message_update("/banklar"))
    sent = [c for c in session.calls if isinstance(c, SendMessage)]
    edited = [c for c in session.calls if isinstance(c, EditMessageText)]
    assert sent and "yuklanmoqda" in sent[0].text
    assert edited and "USD/UZS" in edited[0].text
    # B5: middleware haqiqiy foydalanuvchini saqlaydi (botni yoki None ni emas)
    assert tracked and tracked[0]["user_id"] == 5 and tracked[0]["language_code"] == "ru"


async def test_start_and_help_commands(bot_and_dp):
    bot, dp, session, _ = bot_and_dp
    await dp.feed_update(bot, _message_update("/start"))
    await dp.feed_update(bot, _message_update("/help"))
    texts = [c.text for c in session.calls if isinstance(c, SendMessage)]
    assert any("Salom" in t for t in texts)
    assert any("/banklar" in t for t in texts)


@pytest.mark.filterwarnings("ignore:Detected unknown update type")
async def test_webhook_requires_secret_token(aiohttp_client, bot_and_dp, fake_config, monkeypatch):
    from backend.api_server import create_app
    from telegram_bot.bot import register_webhook_handler

    monkeypatch.setattr(fake_config, "WEBHOOK_SECRET", "hook-secret_123")
    bot, dp, _, _ = bot_and_dp
    app = create_app(bot=bot)
    register_webhook_handler(app, bot, dp)
    client = await aiohttp_client(app)
    update = {"update_id": 99}
    assert (await client.post("/webhook", json=update)).status == 401
    forged = await client.post("/webhook", json=update, headers={"X-Telegram-Bot-Api-Secret-Token": "guess"})
    assert forged.status == 401
    ok = await client.post("/webhook", json=update, headers={"X-Telegram-Bot-Api-Secret-Token": "hook-secret_123"})
    assert ok.status == 200
