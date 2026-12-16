"use client";

import { useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth/auth-provider";
import { adminApi } from "@/lib/admin/api";
import { errorCode, errorText } from "@/lib/admin/errors";
import { fmtAgo, fmtDate, fmtDateTime, fmtDayLong, fmtInt, initials } from "@/lib/admin/format";
import { PLATFORMS, type UserActivity, type UserDetail } from "@/lib/admin/types";
import { useAdminQuery, useNow } from "@/lib/admin/use-admin-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "../confirm-dialog";
import { ErrorNotice } from "../error-notice";
import { PLATFORM_META, PlatformBadge, PlatformKey } from "../platform";
import { PROVIDER_LABEL } from "./user-labels";

const REASON_MAX = 300;

// Foydalanuvchi tafsiloti (o'ngdan chiqadigan drawer, URL: ?uid=): profil, platformalar, faollik,
// ogohlantirishlar va bloklash/blokdan chiqarish (sabab bilan, tasdiqlash oynasi orqali)
export function UserDrawer({ uid, onClose, onChanged }: { uid: string | null; onClose: () => void; onChanged: () => void }) {
  const detail = useAdminQuery(uid ? `user:${uid}` : null, (signal) => adminApi.user(uid as string, signal));
  const user = detail.data?.user;

  return (
    <Dialog open={uid !== null} onClose={onClose} side="right" title={user ? user.name || user.username || "Foydalanuvchi" : "Foydalanuvchi"}>
      {detail.error ? (
        <ErrorNotice error={detail.error} onRetry={detail.reload} />
      ) : !user ? (
        <DrawerSkeleton />
      ) : (
        <UserDetailView
          user={user}
          onChanged={() => {
            detail.reload();
            onChanged();
          }}
        />
      )}
    </Dialog>
  );
}

function DrawerSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Yuklanmoqda">
      <div className="flex items-center gap-3">
        <Skeleton className="size-12 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-28" />
        </div>
      </div>
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

function UserDetailView({ user, onChanged }: { user: UserDetail; onChanged: () => void }) {
  const now = useNow();
  const { user: me } = useAuth();
  const isSelf = me?.uid === user.uid;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-base font-bold text-primary">
          {initials(user.name || user.username)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-bold text-text">{user.name || user.username || "Nomsiz"}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {user.blocked ? <Badge tone="danger">Bloklangan</Badge> : <Badge tone="success">Faol</Badge>}
            {user.is_admin && <Badge tone="accent">Admin</Badge>}
            {isSelf && <Badge tone="primary">Siz</Badge>}
          </div>
        </div>
      </div>

      {user.blocked && (
        <Notice tone="danger" title="Hisob bloklangan">
          {user.blocked_reason ? <>Sabab: {user.blocked_reason}</> : "Sabab koʻrsatilmagan."} Sayt va ilovada kira olmaydi, bot javob bermaydi, xabarlar
          yuborilmaydi.
        </Notice>
      )}

      <Section title="Maʼlumotlar">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <Info label="UID">
            <span className="font-mono text-xs break-all">{user.uid}</span>
          </Info>
          <Info label="Kirish usuli">{PROVIDER_LABEL[user.provider] ?? user.provider}</Info>
          <Info label="Telegram ID">{user.telegram_id ? <span className="num">{user.telegram_id}</span> : "—"}</Info>
          <Info label="Username">{user.username ? `@${user.username}` : "—"}</Info>
          <Info label="Pochta">{user.email ? <span className="break-all">{user.email}</span> : "—"}</Info>
          <Info label="Roʻyxatdan oʻtgan">{fmtDate(user.created_at)}</Info>
          <Info label="Oxirgi faollik">
            {fmtAgo(user.last_seen, now)} <span className="text-xs text-muted">({fmtDateTime(user.last_seen)})</span>
          </Info>
          <Info label="Portfel">{user.portfolio_items ? `${fmtInt(user.portfolio_items)} ta aktiv` : "Boʻsh"}</Info>
        </dl>
      </Section>

      <Section title="Qaysi platformalardan foydalanadi">
        {user.platforms.length ? (
          <div className="flex flex-wrap gap-2">
            {PLATFORMS.filter((p) => user.platforms.includes(p)).map((p) => (
              <PlatformBadge key={p} platform={p} className="px-2.5 py-1 text-sm" />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">Hali kuzatilgan tashrif yoʻq.</p>
        )}
      </Section>

      <Section title="Oxirgi faollik (kunlar boʻyicha)">
        <ActivityList recent={user.recent} />
      </Section>

      <Section title={`Kurs ogohlantirishlari (${user.alerts.length})`}>
        {user.alerts.length ? (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {user.alerts.map((alert) => (
              <li key={alert.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span>
                  <b>{alert.currency}</b> {alert.direction === "below" ? "≤" : "≥"}{" "}
                  <span className="num">{fmtInt(alert.threshold)}</span> soʻm
                </span>
                {alert.active ? <Badge tone="success">Faol</Badge> : <Badge>Ishlagan {fmtDate(alert.triggered_at)}</Badge>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Ogohlantirish yoʻq.</p>
        )}
      </Section>

      <BlockControls user={user} isSelf={isSelf} onChanged={onChanged} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">{title}</h3>
      {children}
    </section>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-text">{children}</dd>
    </div>
  );
}

// Kun → platformalar (so'rovlar soni). Backend oxirgi 30 ta (kun × platforma) yozuvni beradi.
function ActivityList({ recent }: { recent: UserActivity[] }) {
  if (!recent.length) return <p className="text-sm text-muted">Faollik yozuvi yoʻq.</p>;
  const days = [...new Set(recent.map((r) => r.day))];
  return (
    <ul className="divide-y divide-line rounded-xl border border-line text-sm">
      {days.map((day) => (
        <li key={day} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <span className="text-text">{fmtDayLong(day, true)}</span>
          <span className="flex flex-wrap gap-3">
            {recent
              .filter((r) => r.day === day)
              .map((r) => (
                <span key={r.platform} className="inline-flex items-center gap-1.5 text-xs text-muted" title={PLATFORM_META[r.platform]?.label}>
                  <PlatformKey platform={r.platform} />
                  {PLATFORM_META[r.platform]?.short ?? r.platform}
                  <span className="num font-semibold text-text">{fmtInt(r.hits)}</span>
                </span>
              ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

const BLOCK_ERRORS: Record<string, string> = {
  self_block: "Oʻzingizni bloklay olmaysiz.",
  admin_block: "Adminni bloklab boʻlmaydi — avval uni «Texnik sozlamalar → Adminlar» roʻyxatidan chiqaring.",
};

function BlockControls({ user, isSelf, onChanged }: { user: UserDetail; isSelf: boolean; onChanged: () => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const blocking = !user.blocked;
  const locked = blocking && (isSelf || user.is_admin);

  const submit = async () => {
    setBusy(true);
    try {
      await adminApi.blockUser(user.uid, blocking, blocking ? reason.trim() : undefined);
      toast(blocking ? "Foydalanuvchi bloklandi" : "Blokdan chiqarildi", "success");
      setOpen(false);
      setReason("");
      onChanged();
    } catch (error) {
      toast(BLOCK_ERRORS[errorCode(error) ?? ""] ?? errorText(error), "danger");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-line bg-surface-2/60 p-4">
      <h3 className="text-sm font-bold text-text">{blocking ? "Bloklash" : "Blokdan chiqarish"}</h3>
      <p className="mt-1 text-sm text-muted">
        {locked
          ? isSelf
            ? "Oʻzingizni bloklay olmaysiz."
            : BLOCK_ERRORS.admin_block
          : blocking
            ? "Bloklangan foydalanuvchi saytga kira olmaydi, bot unga javob bermaydi va unga xabar yuborilmaydi."
            : "Foydalanuvchi yana sayt, bot va ilovadan foydalana oladi."}
      </p>
      <Button className="mt-3" variant={blocking ? "danger" : "outline"} size="sm" disabled={locked} onClick={() => setOpen(true)}>
        {blocking ? "Bloklash…" : "Blokdan chiqarish…"}
      </Button>

      <ConfirmDialog
        open={open}
        title={blocking ? "Foydalanuvchini bloklash" : "Blokdan chiqarish"}
        confirmLabel={blocking ? "Ha, bloklash" : "Ha, blokdan chiqarish"}
        tone={blocking ? "danger" : "primary"}
        busy={busy}
        onConfirm={() => void submit()}
        onClose={() => setOpen(false)}
      >
        <p>
          <b>{user.name || user.username || user.uid}</b>{" "}
          {blocking ? "bloklanadi. Buni istalgan vaqtda bekor qilish mumkin." : "yana barcha xizmatlardan foydalana oladi."}
        </p>
        {blocking && (
          <Field label="Sabab (ixtiyoriy)" hint={`Jurnalga yoziladi. ${reason.length}/${REASON_MAX}`}>
            {(props) => (
              <Textarea {...props} value={reason} maxLength={REASON_MAX} onChange={(e) => setReason(e.target.value)} className="min-h-20" />
            )}
          </Field>
        )}
      </ConfirmDialog>
    </section>
  );
}
