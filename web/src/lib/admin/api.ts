import { apiFetch } from "@/lib/api";
import type {
  AdminUser,
  AuditEntry,
  BankProduct,
  BankProductInput,
  BroadcastItem,
  BroadcastJob,
  BroadcastLang,
  ChannelPostInput,
  ChannelState,
  DataHealth,
  ManualRate,
  OnlineItem,
  Overview,
  Paged,
  SettingsPatch,
  SettingsState,
  UserDetail,
  UsersQuery,
} from "./types";

// Har bir admin endpointi uchun bitta tiplangan funksiya: sahifalar URL va javob shaklini bilmasin.
// Token apiFetch orqali avtomatik qo'shiladi; xato — ApiError {status, code}.

type Sig = AbortSignal | undefined;

function query(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

// Media yuklash sekin internetda uzoq davom etadi — oddiy 25 s yetmaydi
const UPLOAD_TIMEOUT_MS = 180_000;

export const adminApi = {
  overview: (signal?: Sig) => apiFetch<Overview>("/api/admin/overview", { signal }),
  online: (signal?: Sig) => apiFetch<{ items: OnlineItem[] }>("/api/admin/online", { signal }),

  users: (params: UsersQuery, signal?: Sig) =>
    apiFetch<Paged<AdminUser>>(
      `/api/admin/users${query({ q: params.q, platform: params.platform, status: params.status, page: params.page, page_size: params.page_size })}`,
      { signal },
    ),
  user: (uid: string, signal?: Sig) => apiFetch<{ user: UserDetail }>(`/api/admin/user${query({ uid })}`, { signal }),
  blockUser: (uid: string, blocked: boolean, reason?: string) =>
    apiFetch("/api/admin/user/block", { method: "POST", body: { uid, blocked, reason: reason || undefined } }),

  broadcastAudience: (lang: BroadcastLang, signal?: Sig) =>
    apiFetch<{ count: number }>(`/api/admin/broadcast-audience${query({ lang })}`, { signal }),
  startBroadcast: (text: string, lang: BroadcastLang, media: File | null) => {
    if (!media) return apiFetch<BroadcastJob>("/api/admin/broadcast", { method: "POST", body: { text, lang } });
    const form = new FormData();
    form.set("text", text);
    form.set("lang", lang);
    form.set("media", media, media.name);
    return apiFetch<BroadcastJob>("/api/admin/broadcast", { method: "POST", form, timeoutMs: UPLOAD_TIMEOUT_MS });
  },
  broadcastStatus: (jobId: string, signal?: Sig) =>
    apiFetch<BroadcastJob>(`/api/admin/broadcast/${encodeURIComponent(jobId)}`, { signal }),
  broadcasts: (page: number, signal?: Sig) => apiFetch<Paged<BroadcastItem>>(`/api/admin/broadcasts${query({ page })}`, { signal }),

  channel: (signal?: Sig) => apiFetch<ChannelState>("/api/admin/channel", { signal }),
  createChannelPost: (input: ChannelPostInput) =>
    apiFetch<{ id: number; status: string }>("/api/admin/channel/posts", { method: "POST", body: input }),
  deleteChannelPost: (id: number) => apiFetch(`/api/admin/channel/posts/${id}`, { method: "DELETE" }),

  bankProducts: (signal?: Sig) => apiFetch<{ items: BankProduct[] }>("/api/admin/bank-products", { signal }),
  createBankProduct: (input: BankProductInput) =>
    apiFetch<{ id: number }>("/api/admin/bank-products", { method: "POST", body: input }),
  updateBankProduct: (id: number, input: Partial<BankProductInput>) =>
    apiFetch(`/api/admin/bank-products/${id}`, { method: "PUT", body: input }),
  deleteBankProduct: (id: number) => apiFetch(`/api/admin/bank-products/${id}`, { method: "DELETE" }),

  rates: (signal?: Sig) => apiFetch<{ items: ManualRate[] }>("/api/admin/rates", { signal }),
  setRate: (currency: string, buy: number, sell: number) =>
    apiFetch("/api/admin/rate", { method: "POST", body: { currency, buy, sell } }),

  dataHealth: (signal?: Sig) => apiFetch<DataHealth>("/api/admin/data-health", { signal }),
  dataRefresh: () => apiFetch<{ message?: string }>("/api/admin/data-refresh", { method: "POST" }),

  settings: (signal?: Sig) => apiFetch<SettingsState>("/api/admin/settings", { signal }),
  saveSettings: (values: SettingsPatch) =>
    apiFetch<{ saved: string[] }>("/api/admin/settings", { method: "PUT", body: { values } }),

  audit: (page: number, signal?: Sig) => apiFetch<Paged<AuditEntry>>(`/api/admin/audit${query({ page })}`, { signal }),
};
