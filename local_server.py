"""
Lokal ishlab chiqish uchun ODDIY statik server — faqat fayllarni beradi.

  python local_server.py            → http://127.0.0.1:3000/frontend/
  python local_server.py --port 5500

Repo ildizini beradi, shuning uchun frontend `../backend/banks_data.json` ni lokal o'qiy oladi.
Faqat 127.0.0.1 da tinglaydi, hech qanday API/admin endpoint yo'q va bot tokeni ishlatilmaydi.
Haqiqiy API kerak bo'lsa backendni alohida ishga tushiring (README: "Lokal ishga tushirish"):
  cd backend && python -m telegram_bot.bot
va brauzer konsolida: localStorage.setItem('bn_api_base', 'http://127.0.0.1:8080')
"""
import argparse
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent


class DevHandler(SimpleHTTPRequestHandler):
    """Kesh o'chirilgan statik handler — o'zgarishlar darhol ko'rinsin."""

    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".json": "application/json",
        ".webmanifest": "application/manifest+json",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_head(self):
        # .env, .git, .venv kabi yashirin fayllar va kalit fayllari hech qachon berilmaydi
        if is_private_path(self.path):
            self.send_error(404, "File not found")
            return None
        return super().send_head()


_PRIVATE_NAMES = ("firebase_key.json", "secrets.py", "config.py")


def is_private_path(url_path: str) -> bool:
    parts = [p for p in url_path.split("?", 1)[0].split("#", 1)[0].split("/") if p]
    if any(p.startswith(".") or p.startswith("%2e") or p.startswith("%2E") for p in parts):
        return True
    name = parts[-1].lower() if parts else ""
    return name in _PRIVATE_NAMES or name.startswith("service_account") or name.endswith((".env", ".pem", ".key"))


def main() -> None:
    parser = argparse.ArgumentParser(description="BankNews lokal statik server")
    parser.add_argument("--port", type=int, default=3000)
    args = parser.parse_args()

    handler = functools.partial(DevHandler, directory=str(REPO_ROOT))
    # Faqat lokal: tarmoqdagi boshqa qurilmalar ulanolmaydi
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"Statik server: http://127.0.0.1:{args.port}/frontend/  (to'xtatish: Ctrl+C)")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
