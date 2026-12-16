"use client";

import { useEffect, useRef } from "react";
import type { TelegramWidgetUser } from "@/lib/auth/types";

const CALLBACK = "__bnTelegramAuth";

// Rasmiy Telegram Login Widget (https://core.telegram.org/widgets/login).
// Faqat BotFather'da /setdomain qilingan domenda ishlaydi — localhost'da "Bot domain invalid" chiqadi.
export function TelegramLoginButton({
  botUsername,
  lang,
  onAuth,
}: {
  botUsername: string;
  lang: string;
  onAuth: (user: TelegramWidgetUser) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onAuthRef = useRef(onAuth);

  useEffect(() => {
    onAuthRef.current = onAuth;
  }, [onAuth]);

  useEffect(() => {
    const container = containerRef.current;
    if (!botUsername || !container) return;
    // Widget global funksiyani nomi bo'yicha chaqiradi — eng oxirgi onAuth ga yo'naltiramiz
    (window as unknown as Record<string, unknown>)[CALLBACK] = (user: TelegramWidgetUser) => onAuthRef.current(user);
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.setAttribute("data-telegram-login", botUsername.replace(/^@/, ""));
    script.setAttribute("data-size", "large");
    script.setAttribute("data-radius", "12");
    script.setAttribute("data-request-access", "write");
    script.setAttribute("data-userpic", "false");
    script.setAttribute("data-lang", lang);
    script.setAttribute("data-onauth", `${CALLBACK}(user)`);
    container.replaceChildren(script);
    return () => {
      container.replaceChildren();
      delete (window as unknown as Record<string, unknown>)[CALLBACK];
    };
  }, [botUsername, lang]);

  return <div ref={containerRef} className="flex min-h-10 justify-center" />;
}
