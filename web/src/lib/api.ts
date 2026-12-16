import { API_BASE_DEFAULT, STORAGE } from "./config";

// Backend bilan yagona aloqa nuqtasi: timeout, Bearer token, JSON va bir xil xato turi.
// Render bepul tarifi uxlab qolsa birinchi so'rov ~50 s cho'zilishi mumkin — shuning uchun timeout kengroq.

export type ApiErrorCode = "network" | "timeout" | "unauthorized" | "forbidden" | "blocked" | "reauth_required" | "server" | string;

export class ApiError extends Error {
  status: number;
  code: ApiErrorCode;
  constructor(message: string, status: number, code: ApiErrorCode) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

type TokenGetter = () => Promise<string | null>;
let tokenGetter: TokenGetter | null = null;

// AuthProvider ishga tushganda o'z token olish funksiyasini shu yerga ulaydi
export function setAuthTokenGetter(getter: TokenGetter | null) {
  tokenGetter = getter;
}

export function getApiBase(): string {
  if (typeof window !== "undefined") {
    try {
      const override = window.localStorage.getItem(STORAGE.apiBase);
      if (override) return override.replace(/\/$/, "");
    } catch {
      // localStorage yopiq bo'lishi mumkin (maxfiy rejim) — standart manzil ishlatiladi
    }
  }
  return API_BASE_DEFAULT.replace(/\/$/, "");
}

export type ApiOptions = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;            // JSON qilib yuboriladi
  form?: FormData;           // multipart (masalan broadcast media)
  auth?: boolean;            // default true — token bo'lsa qo'shiladi
  token?: string | null;     // aniq token (masalan kirish paytida)
  timeoutMs?: number;
  signal?: AbortSignal;
};

function statusCode(status: number): ApiErrorCode {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status >= 500) return "server";
  return "error";
}

export async function apiFetch<T = Record<string, unknown>>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = "GET", body, form, auth = true, timeoutMs = 25000, signal } = options;
  const headers: Record<string, string> = {};
  const token = options.token !== undefined ? options.token : auth && tokenGetter ? await tokenGetter() : null;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined && !form) headers["Content-Type"] = "application/json";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort("timeout"), timeoutMs);
  // Token kutilayotganda (await yuqorida) chaqiruvchi allaqachon bekor qilgan bo'lishi mumkin — "abort" hodisasi qayta kelmaydi
  if (signal?.aborted) controller.abort(signal.reason);
  else signal?.addEventListener("abort", () => controller.abort(signal.reason), { once: true });

  let response: Response;
  try {
    response = await fetch(`${getApiBase()}${path}`, {
      method,
      headers,
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
      signal: controller.signal,
    });
  } catch {
    const timedOut = controller.signal.reason === "timeout";
    throw new ApiError(timedOut ? "timeout" : "network", 0, timedOut ? "timeout" : "network");
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 204) return {} as T;
  let data: Record<string, unknown> = {};
  try {
    data = await response.json();
  } catch {
    // JSON bo'lmagan javob (masalan proxy xato sahifasi)
  }
  if (!response.ok || data.ok === false) {
    const code = (typeof data.code === "string" && data.code) || statusCode(response.status);
    const message = typeof data.error === "string" ? data.error : code;
    throw new ApiError(message, response.status, code);
  }
  return data as T;
}
