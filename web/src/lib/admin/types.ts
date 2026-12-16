// Admin API javoblari tiplari (docs/web-contract.md §3.2 + backend NOTES dagi aniqlashtirishlar).
// Backend sanalarni ISO matn, Decimal ni son qilib qaytaradi.

export const PLATFORMS = ["web", "tg_bot", "tg_miniapp", "mobile"] as const;
export type Platform = (typeof PLATFORMS)[number];

export type Paged<T> = { items: T[]; total: number; page: number; page_size: number };

// ── Umumiy ko'rinish ─────────────────────────────────────────────────────────

export type PlatformCounts = { online: number; today: number; week: number; month: number; total: number };

export type OverviewTotals = {
  online: number;
  today: number;
  registered_users: number;
  bot_users: number;
  active_alerts: number;
  portfolios: number;
  blocked: number;
};

export type DailyRow = { day: string } & Record<Platform, number>;

export type Overview = {
  generated_at: string;
  online_window_min: number;
  platforms: Record<Platform, PlatformCounts>;
  totals: OverviewTotals;
  daily: DailyRow[];
};

export type OnlineUser = { uid: string; name: string; email: string | null; username: string | null };

export type OnlineItem = {
  visitor_id: string;
  platform: Platform;
  last_seen: string;
  last_path: string | null;
  device: string | null;
  lang: string | null;
  user: OnlineUser | null;
};

// ── Foydalanuvchilar ─────────────────────────────────────────────────────────

export type UserStatusFilter = "all" | "active" | "blocked";

export type AdminUser = {
  uid: string;
  name: string;
  email: string | null;
  username: string | null;
  telegram_id: number | null;
  provider: string;
  platforms: Platform[];
  created_at: string | null;
  last_seen: string | null;
  blocked: boolean;
  is_admin: boolean;
};

export type UserAlert = {
  id: number;
  currency: string;
  direction: string;
  threshold: number;
  active: boolean;
  created_at: string | null;
  triggered_at: string | null;
};

export type UserActivity = { day: string; platform: Platform; hits: number };

export type UserDetail = AdminUser & {
  blocked_reason: string | null;
  alerts: UserAlert[];
  portfolio_items: number;
  recent: UserActivity[];
};

export type UsersQuery = { q?: string; platform?: Platform | ""; status?: UserStatusFilter; page?: number; page_size?: number };

// ── Xabar yuborish (broadcast) ───────────────────────────────────────────────

export type BroadcastLang = "all" | "uz" | "ru" | "en";
export type BroadcastStatus = "queued" | "running" | "done" | "failed" | "interrupted";

export type BroadcastJob = {
  job_id: string;
  status: BroadcastStatus;
  total: number;
  sent: number;
  failed: number;
  started_at: number | null; // epoch soniya
  finished_at: number | null;
  message?: string;
  duplicate?: boolean;
};

export type BroadcastItem = {
  id: string;
  text: string;
  lang: BroadcastLang;
  has_media: boolean;
  status: BroadcastStatus;
  total: number;
  sent: number;
  failed: number;
  created_by: string | null;
  created_at: string | null;
  finished_at: string | null;
};

// ── Kanal ────────────────────────────────────────────────────────────────────

export type ScheduledPostStatus = "pending" | "sending" | "sent" | "failed" | "cancelled";

export type ScheduledPost = {
  id: number;
  text: string;
  photo_url: string | null;
  send_at: string | null;
  status: ScheduledPostStatus;
  sent_at: string | null;
  error: string | null;
  created_by: string | null;
};

export type ChannelState = {
  channel_id: string;
  channel_url: string;
  auto: { enabled: boolean; times: string[] };
  scheduled: ScheduledPost[];
  recent_slots: { slot: string; sent_at: string }[];
};

export type ChannelPostInput = { text: string; photo_url?: string | null; send_at?: string | null };

// ── Kurslar va bank mahsulotlari ─────────────────────────────────────────────

export type ProductKind = "deposit" | "credit";

export type BankProduct = {
  id: number;
  bank: string;
  kind: ProductKind;
  rate: number;
  min_amount: number | null;
  max_amount: number | null;
  term_months: number | null;
  currency: string;
  note: string | null;
  as_of: string | null;
  updated_at: string | null;
  active: boolean;
  updated_by: string | null;
};

export type BankProductInput = {
  bank: string;
  kind: ProductKind;
  rate: number;
  min_amount?: number | null;
  max_amount?: number | null;
  term_months?: number | null;
  currency?: string;
  note?: string | null;
  as_of?: string | null;
  active?: boolean;
};

export type ManualRate = { currency: string; buy: number; sell: number; updated_at: string | null };

export type WorkflowRun = {
  id: number;
  status: string | null; // queued | in_progress | completed
  conclusion: string | null; // success | failure | cancelled | null
  created_at: string | null;
  html_url: string | null;
};

export type DataHealth = {
  banks_data: {
    updated: string | null;
    age_minutes: number | null;
    stale: boolean;
    source?: string | null;
    currencies: Record<string, { banks: number }>;
    cbu: Record<string, number>;
    metals: Record<string, unknown> | null;
    metals_updated: string | null;
  };
  workflow: { runs: WorkflowRun[] } | null;
  can_trigger: boolean;
};

// ── Sozlamalar ───────────────────────────────────────────────────────────────

export type SettingType = "text" | "textarea" | "bool" | "list" | "time-list" | "secret";
export type SettingValue = string | boolean | string[];

export type SettingItem = {
  key: string;
  label: string;
  description: string;
  type: SettingType;
  value?: SettingValue;
  is_set?: boolean;
  last4?: string | null;
  source: "db" | "env" | "default";
  env_name?: string;
  env_value?: SettingValue;
  public: boolean;
};

export type SettingsGroup = { key: string; title: string; items: SettingItem[] };

export type ChecklistItem = { key: string; label: string; ok: boolean | null; hint: string; manual?: boolean };

export type SettingsState = { groups: SettingsGroup[]; checklist: ChecklistItem[] };

// PUT: sir uchun null — o'chirish; kalit yuborilmasa — o'zgarmaydi
export type SettingsPatch = Record<string, SettingValue | null>;

// ── Jurnal ───────────────────────────────────────────────────────────────────

export type AuditEntry = {
  id: number;
  actor_uid: string | null;
  actor_name: string | null;
  action: string;
  target: string | null;
  details: Record<string, unknown>;
  created_at: string;
};
