"use client";

import { useEffect, useState, type RefObject } from "react";
import { useAuth } from "@/lib/auth/auth-provider";
import { adminApi } from "@/lib/admin/api";
import { describeError, errorCode } from "@/lib/admin/errors";
import type { SettingsGroup, SettingsPatch } from "@/lib/admin/types";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { useToast } from "@/components/ui/toast";
import { ErrorNotice } from "../error-notice";
import { SettingRow, type FieldDraft, type SecretDraft } from "./setting-field";

const KEEP: SecretDraft = { mode: "keep", value: "" };

type SaveProblem = { kind: "reauth" | "lockout" | "other"; error?: unknown };

// Bitta guruh (Umumiy, Telegram, Adminlar …) — o'z "Saqlash" tugmasi bilan: faqat o'zgargan kalitlar yuboriladi.
// Sir: "" yoki yuborilmasa — o'zgarmaydi, null — o'chiriladi (backend kontrakti).
export function SettingsGroupCard({
  group,
  onSaved,
  dirtyGroups,
}: {
  group: SettingsGroup;
  onSaved: () => void;
  dirtyGroups: RefObject<Set<string>>;
}) {
  const toast = useToast();
  const { signOut } = useAuth();
  const [drafts, setDrafts] = useState<Record<string, FieldDraft>>({});
  const [secrets, setSecrets] = useState<Record<string, SecretDraft>>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<SaveProblem | null>(null);

  const patch = buildPatch(group, drafts, secrets);
  const dirty = Object.keys(patch).length > 0 || Object.values(secrets).some((s) => s.mode === "replace" && !s.value.trim());
  const emptySecret = Object.values(secrets).some((s) => s.mode === "replace" && !s.value.trim());

  // Sahifadan chiqib ketishda "saqlanmagan o'zgarish" ogohlantirishi uchun (ref — qayta render shart emas)
  useEffect(() => {
    const set = dirtyGroups.current;
    if (dirty) set.add(group.key);
    else set.delete(group.key);
    return () => {
      set.delete(group.key);
    };
  }, [dirty, group.key, dirtyGroups]);

  const reset = () => {
    setDrafts({});
    setSecrets({});
    setProblem(null);
  };

  const save = async () => {
    setSaving(true);
    setProblem(null);
    try {
      const result = await adminApi.saveSettings(patch);
      toast(result.saved.length ? `Saqlandi: ${result.saved.length} ta sozlama` : "Oʻzgarish yoʻq", "success");
      reset();
      onSaved();
    } catch (error) {
      const code = errorCode(error);
      if (code === "reauth_required") setProblem({ kind: "reauth" });
      else if (code === "self_lockout") setProblem({ kind: "lockout" });
      else setProblem({ kind: "other", error });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card id={group.key} className="scroll-mt-20">
      <CardHeader title={group.title} />
      <div className="divide-y divide-line px-5 pt-5">
        {group.items.map((item) => (
          <SettingRow
            key={item.key}
            item={item}
            draft={drafts[item.key]}
            secret={secrets[item.key] ?? KEEP}
            onChange={(value) => setDrafts((d) => ({ ...d, [item.key]: value }))}
            onSecretChange={(value) => setSecrets((s) => ({ ...s, [item.key]: value }))}
          />
        ))}
      </div>

      <div className="mt-5 space-y-3 border-t border-line px-5 py-4">
        {problem?.kind === "reauth" && (
          <Notice
            tone="warning"
            title="Qayta kirish kerak"
            action={
              <Button size="sm" variant="outline" onClick={() => void signOut()}>
                Qayta kirish
              </Button>
            }
          >
            Xavfsizlik uchun sirlarni faqat oxirgi 15 daqiqa ichida kirgan admin oʻzgartira oladi. Chiqib, qayta kiring va sirni yana kiriting —
            kiritilgan qiymat saqlanmaydi.
          </Notice>
        )}
        {problem?.kind === "lockout" && (
          <Notice tone="danger" title="Oʻzingizni chiqara olmaysiz">
            Bu oʻzgarish sizni admin roʻyxatidan chiqaradi va panelga kira olmay qolasiz. Oʻz ID/pochtangizni roʻyxatda qoldiring yoki buni boshqa
            admin bajarsin.
          </Notice>
        )}
        {problem?.kind === "other" &&
          (describeError(problem.error).kind === "request" ? (
            <Notice tone="danger" title="Saqlanmadi">
              {describeError(problem.error).message}
            </Notice>
          ) : (
            <ErrorNotice error={problem.error} />
          ))}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {dirty && <span className="mr-auto text-xs font-semibold text-accent">Saqlanmagan oʻzgarishlar bor</span>}
          {emptySecret && <span className="text-xs text-muted">Yangi sir qiymatini kiriting yoki «Bekor» bosing</span>}
          <Button variant="ghost" onClick={reset} disabled={!dirty || saving}>
            Bekor qilish
          </Button>
          <Button onClick={() => void save()} loading={saving} disabled={!dirty || emptySecret}>
            Saqlash
          </Button>
        </div>
      </div>
    </Card>
  );
}

function buildPatch(group: SettingsGroup, drafts: Record<string, FieldDraft>, secrets: Record<string, SecretDraft>): SettingsPatch {
  const patch: SettingsPatch = {};
  for (const item of group.items) {
    if (item.type === "secret") {
      const secret = secrets[item.key];
      if (secret?.mode === "clear") patch[item.key] = null;
      else if (secret?.mode === "replace" && secret.value.trim()) patch[item.key] = secret.value.trim();
      continue;
    }
    const draft = drafts[item.key];
    if (draft !== undefined) patch[item.key] = draft;
  }
  return patch;
}
