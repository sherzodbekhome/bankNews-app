import { ApiError, getApiBase } from "@/lib/api";

// Xatoni adminga tushunarli o'zbekcha matnga aylantirish. Server matni bo'lsa — o'shani (qisqa, o'zbekcha),
// texnik kodlar (network/timeout/503) — o'zimizning tushuntirishimiz bilan.

export type ErrorKind = "db" | "auth" | "forbidden" | "network" | "timeout" | "server" | "request" | "unknown";
export type ErrorInfo = { kind: ErrorKind; title: string; message: string; code?: string; status?: number };

export const DB_DOWN_TEXT = "Maʼlumotlar bazasi ulanmagan — Texnik sozlamalar → tayyorlik roʻyxatiga qarang.";

// Server matnlarida oddiy apostrof (o'z, ma'lumot) — panelda rasmiy belgilar (oʻz, maʼlumot) ko'rinsin
export function uzQuotes(text: string): string {
  // Lotin o'zbek matni ASCII harflardan iborat — lookbehind/\p{L} siz (tsconfig target ES2017)
  return text
    .replace(/([oOgG])['‘’`](?=[A-Za-z])/g, "$1ʻ")
    .replace(/([A-Za-z])['’](?=[A-Za-z])/g, "$1ʼ");
}

export function errorCode(error: unknown): string | undefined {
  return error instanceof ApiError ? error.code : undefined;
}

export function describeError(error: unknown): ErrorInfo {
  if (!(error instanceof ApiError)) {
    return { kind: "unknown", title: "Kutilmagan xato", message: "Sahifani yangilab koʻring." };
  }
  const base = { code: error.code, status: error.status };
  const serverText = error.message && error.message !== error.code ? uzQuotes(error.message) : "";

  if (error.code === "network") {
    return { ...base, kind: "network", title: "Server bilan aloqa yoʻq", message: `Internet yoki server ishlamayapti (${getApiBase()}).` };
  }
  if (error.code === "timeout") {
    return {
      ...base,
      kind: "timeout",
      title: "Server javob bermadi",
      message: "Server uxlab yotgan boʻlishi mumkin (bepul hosting) — bir daqiqadan soʻng qayta urinib koʻring.",
    };
  }
  // 503 — kontrakt boʻyicha "DB yoʻq"; faqat broadcast "Bot sozlanmagan" ham 503 qaytaradi
  if (error.status === 503 && !/bot/i.test(serverText)) {
    return { ...base, kind: "db", title: "Maʼlumotlar bazasi ulanmagan", message: DB_DOWN_TEXT };
  }
  if (error.status === 401) {
    return { ...base, kind: "auth", title: "Sessiya tugagan", message: serverText || "Qaytadan kiring." };
  }
  if (error.status === 403) {
    return { ...base, kind: "forbidden", title: "Ruxsat yoʻq", message: serverText || "Bu amal faqat adminlar uchun." };
  }
  if (error.status >= 500) {
    return { ...base, kind: "server", title: "Server xatosi", message: serverText || "Birozdan soʻng qayta urinib koʻring." };
  }
  return { ...base, kind: "request", title: "Bajarilmadi", message: serverText || "Soʻrov rad etildi." };
}

// Toast uchun bitta qator
export function errorText(error: unknown): string {
  const info = describeError(error);
  return info.kind === "request" ? info.message : `${info.title}: ${info.message}`;
}
