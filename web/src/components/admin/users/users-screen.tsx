"use client";

import { useEffect, useState } from "react";
import { adminApi } from "@/lib/admin/api";
import { PLATFORMS, type AdminUser, type Platform, type UserStatusFilter } from "@/lib/admin/types";
import { useAdminQuery, useDebounced, useNow } from "@/lib/admin/use-admin-query";
import { pageParam, useUrlParams } from "@/lib/admin/use-url-params";
import { fmtAgo, fmtDate, fmtDateTime, fmtInt, initials } from "@/lib/admin/format";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { ErrorNotice } from "../error-notice";
import { IconSearch, IconUsers } from "../icons";
import { PageHeader } from "../page-header";
import { Pagination } from "../pagination";
import { PLATFORM_META, PlatformList, isPlatform } from "../platform";
import { TableSkeleton } from "../table-skeleton";
import { UserDrawer } from "./user-drawer";
import { PROVIDER_LABEL, secondaryLine } from "./user-labels";

const PAGE_SIZE = 50;

function statusParam(value: string | null): UserStatusFilter {
  return value === "active" || value === "blocked" ? value : "all";
}

export function UsersScreen() {
  const { params, update } = useUrlParams();
  const platform: Platform | "" = isPlatform(params.get("platform")) ? (params.get("platform") as Platform) : "";
  const status = statusParam(params.get("status"));
  const page = pageParam(params.get("page"));
  const q = params.get("q") ?? "";
  const uid = params.get("uid");
  const now = useNow();

  // Qidiruv: maydon darhol yangilanadi, URL (va so'rov) — yozish to'xtagach
  const [text, setText] = useState(q);
  const debounced = useDebounced(text.trim(), 350);
  // URL dagi q tashqaridan o'zgarsa (menyu havolasi, orqaga tugmasi) — maydon ham shunga moslashadi,
  // aks holda maydonda "ali" turadi-yu, ro'yxat filtrsiz chiqadi. O'zimiz yozgan q (debounced) e'tiborsiz.
  const [seenQ, setSeenQ] = useState(q);
  if (q !== seenQ) {
    setSeenQ(q);
    if (q !== debounced) setText(q);
  }
  useEffect(() => {
    if (debounced !== (new URLSearchParams(window.location.search).get("q") ?? "")) update({ q: debounced, page: null });
  }, [debounced, update]);

  const key = JSON.stringify({ q, platform, status, page });
  const users = useAdminQuery(key, (signal) => adminApi.users({ q, platform, status, page, page_size: PAGE_SIZE }, signal));
  const list = users.data ?? users.lastData;

  // Sahifa bo'shab qolsa (masalan "Bloklangan" filtrida oxirgi sahifadagi yagona odam blokdan chiqarildi
  // yoki eski havola ?page=9) — oxirgi mavjud sahifaga o'tamiz, aks holda "Hech narsa topilmadi" chiqib, sahifalash yo'qoladi
  const current = users.data;
  useEffect(() => {
    if (!current || current.items.length > 0 || page <= 1) return;
    const last = Math.max(1, Math.ceil(current.total / current.page_size));
    if (last < page) update({ page: last > 1 ? last : null });
  }, [current, page, update]);

  const openUser = (target: AdminUser) => update({ uid: target.uid }, "push");
  const filtered = Boolean(q || platform || status !== "all");

  return (
    <>
      <PageHeader
        title="Foydalanuvchilar"
        description="Sayt hisoblari va bot foydalanuvchilari bitta roʻyxatda. Qatorni bosing — batafsil maʼlumot va bloklash."
        actions={
          list && (
            <span className="text-sm text-muted">
              Jami: <span className="num font-semibold text-text">{fmtInt(list.total)}</span>
            </span>
          )
        }
      />

      <Card>
        <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-center">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Qidirish</span>
            <IconSearch className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" />
            <Input
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Ism, pochta, @username yoki Telegram ID"
              className="pl-11"
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2">
              <span className="text-sm font-semibold text-muted">Platforma</span>
              <Select
                value={platform}
                onChange={(e) => update({ platform: e.target.value, page: null })}
                className="w-auto min-w-40"
              >
                <option value="">Barchasi</option>
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {PLATFORM_META[p].label}
                  </option>
                ))}
              </Select>
            </label>
            <Segmented<UserStatusFilter>
              label="Holat"
              value={status}
              onChange={(value) => update({ status: value === "all" ? null : value, page: null })}
              options={[
                { value: "all", label: "Hammasi" },
                { value: "active", label: "Faol" },
                { value: "blocked", label: "Bloklangan" },
              ]}
            />
          </div>
        </div>

        {users.error ? <ErrorNotice error={users.error} onRetry={users.reload} className="m-4" /> : null}

        {users.loading && !list ? (
          <TableSkeleton rows={8} columns={6} />
        ) : list && list.items.length === 0 ? (
          <EmptyState
            icon={<IconUsers className="size-8" />}
            title={filtered ? "Hech narsa topilmadi" : "Hali foydalanuvchi yoʻq"}
            description={
              filtered
                ? "Qidiruv yoki filtrni oʻzgartirib koʻring."
                : "Kimdir saytda roʻyxatdan oʻtsa yoki botga /start bossa — shu yerda paydo boʻladi."
            }
          />
        ) : list ? (
          <div className={cn("transition-opacity", users.refreshing && "opacity-60")} aria-busy={users.refreshing}>
            <UsersTable items={list.items} now={now} onOpen={openUser} />
            <div className="border-t border-line p-4">
              <Pagination page={list.page} pageSize={list.page_size} total={list.total} onChange={(next) => update({ page: next > 1 ? next : null })} />
            </div>
          </div>
        ) : null}
      </Card>

      <UserDrawer uid={uid} onClose={() => update({ uid: null })} onChanged={users.reload} />
    </>
  );
}

function UsersTable({ items, now, onOpen }: { items: AdminUser[]; now: number; onOpen: (user: AdminUser) => void }) {
  return (
    <TableWrap className="relative">
      <Table className="min-w-[860px]">
        <caption className="sr-only">Foydalanuvchilar roʻyxati</caption>
        <THead>
          <tr>
            <TH>Foydalanuvchi</TH>
            <TH>Platformalar</TH>
            <TH>Kirish usuli</TH>
            <TH>Roʻyxatdan oʻtgan</TH>
            <TH>Oxirgi faollik</TH>
            <TH>Holat</TH>
          </tr>
        </THead>
        <TBody>
          {items.map((user) => (
            <TR key={user.uid} className="cursor-pointer" onClick={() => onOpen(user)}>
              <TD>
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary"
                  >
                    {initials(user.name || user.username)}
                  </span>
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpen(user);
                      }}
                      className="max-w-56 truncate text-left font-semibold text-text hover:text-primary hover:underline"
                    >
                      {user.name || user.username || user.email || "Nomsiz"}
                    </button>
                    <p className="max-w-56 truncate text-xs text-muted">{secondaryLine(user)}</p>
                  </div>
                  {user.is_admin && <Badge tone="accent">Admin</Badge>}
                </div>
              </TD>
              <TD>
                <PlatformList platforms={user.platforms} />
              </TD>
              <TD className="whitespace-nowrap text-muted">{PROVIDER_LABEL[user.provider] ?? user.provider}</TD>
              <TD className="num whitespace-nowrap text-muted">{fmtDate(user.created_at)}</TD>
              <TD className="whitespace-nowrap" title={fmtDateTime(user.last_seen)}>
                {fmtAgo(user.last_seen, now)}
              </TD>
              <TD>{user.blocked ? <Badge tone="danger">Bloklangan</Badge> : <Badge tone="success">Faol</Badge>}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </TableWrap>
  );
}
