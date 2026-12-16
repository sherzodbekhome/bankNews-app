"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { adminApi } from "@/lib/admin/api";
import { describeError, errorText } from "@/lib/admin/errors";
import { fmtInt } from "@/lib/admin/format";
import type { BroadcastJob, BroadcastLang } from "@/lib/admin/types";
import { useAdminQuery } from "@/lib/admin/use-admin-query";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Segmented } from "@/components/ui/segmented";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "../confirm-dialog";
import { IconImage, IconSend, IconTrash, IconUsers } from "../icons";
import { LANG_LABEL, LANG_SHORT } from "./broadcast-labels";

// Telegram chegaralari: oddiy xabar 4096 belgi, rasm/video izohi 1024 belgi, fayl 50 MB (bot API)
const TEXT_MAX = 4096;
const CAPTION_MAX = 1024;
const MEDIA_MAX_BYTES = 50 * 1024 * 1024;
const LANGS: BroadcastLang[] = ["all", "uz", "ru", "en"];

type Media = { file: File; url: string; kind: "photo" | "video" };

export function BroadcastComposer({ onStarted }: { onStarted: (job: BroadcastJob) => void }) {
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const mediaHintId = useId();
  const [text, setText] = useState("");
  const [lang, setLang] = useState<BroadcastLang>("all");
  const [media, setMedia] = useState<Media | null>(null);
  const [mediaError, setMediaError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);

  const audience = useAdminQuery(`audience:${lang}`, (signal) => adminApi.broadcastAudience(lang, signal));
  const count = audience.data?.count;

  // Ko'rish uchun yaratilgan blob URL xotirada qolib ketmasin
  useEffect(() => () => {
    if (media) URL.revokeObjectURL(media.url);
  }, [media]);

  const limit = media ? CAPTION_MAX : TEXT_MAX;
  const trimmed = text.trim();
  const tooLong = text.length > limit;
  const canSend = (trimmed.length > 0 || media !== null) && !tooLong && count !== 0;

  const pickFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // bir xil faylni qayta tanlash mumkin bo'lsin
    if (!file) return;
    const kind = file.type.startsWith("video/") ? "video" : file.type.startsWith("image/") ? "photo" : null;
    if (!kind) return setMediaError("Faqat rasm yoki video yuklash mumkin.");
    if (file.size > MEDIA_MAX_BYTES) return setMediaError("Fayl 50 MB dan katta — Telegram qabul qilmaydi.");
    setMediaError("");
    setMedia({ file, url: URL.createObjectURL(file), kind });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (canSend) setConfirming(true);
  };

  const send = async () => {
    setSending(true);
    try {
      const job = await adminApi.startBroadcast(trimmed, lang, media?.file ?? null);
      setConfirming(false);
      if (job.duplicate) {
        toast("Bu xabar hozirgina yuborilgan — mavjud jarayon koʻrsatilmoqda", "info");
      } else {
        toast(`Yuborish boshlandi: ${fmtInt(job.total)} ta foydalanuvchi`, "success");
        setText("");
        setMedia(null);
      }
      onStarted(job);
    } catch (error) {
      // 503 — bot ulanmagan: qayta bosish foyda bermaydi, oynani yopib sababini aytamiz
      if (describeError(error).status === 503) {
        setConfirming(false);
        toast("Bot ishlamayapti — xabar yuborilmadi. Texnik sozlamalar → tayyorlik roʻyxatida BOT_TOKEN ni tekshiring.", "danger");
      } else {
        toast(errorText(error), "danger");
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <Card>
      <CardHeader title="Yangi xabar" description="Bot foydalanuvchilariga (oxirgi 90 kunda faol, bloklanmaganlar) Telegram orqali yuboriladi." />
      <CardBody>
        <form onSubmit={submit} className="grid gap-5 lg:grid-cols-2 lg:gap-8" noValidate>
          <Field
            label="Xabar matni"
            hint={
              <span className={tooLong ? "font-semibold text-danger" : undefined}>
                <span className="num">{fmtInt(text.length)}</span> / <span className="num">{fmtInt(limit)}</span> belgi
                {media ? " (rasm/video izohi chegarasi)" : ""}
              </span>
            }
            error={tooLong ? `Matn ${fmtInt(limit)} belgidan oshmasin.` : undefined}
          >
            {(props) => (
              <Textarea
                {...props}
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={10}
                placeholder="Masalan: Bugun dollar kursi pasaydi — eng foydali banklarni ilovada koʻring."
              />
            )}
          </Field>

          <div className="space-y-5">
            <div>
              <p className="mb-1.5 text-sm font-semibold text-text">Rasm yoki video (ixtiyoriy)</p>
              {media ? (
                <div className="flex items-start gap-3 rounded-xl border border-line bg-surface-2/60 p-3">
                  {media.kind === "photo" ? (
                    // eslint-disable-next-line @next/next/no-img-element -- mahalliy blob URL, optimizatsiya kerak emas
                    <img src={media.url} alt="Tanlangan rasm" className="size-20 rounded-lg object-cover" />
                  ) : (
                    <video src={media.url} className="size-20 rounded-lg bg-black object-cover" muted aria-label="Tanlangan video" />
                  )}
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="truncate font-semibold text-text">{media.file.name}</p>
                    <p className="text-muted">
                      {media.kind === "photo" ? "Rasm" : "Video"} · <span className="num">{(media.file.size / 1024 / 1024).toFixed(1)}</span> MB
                    </p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setMedia(null)} aria-label="Faylni olib tashlash">
                    <IconTrash className="size-4" />
                  </Button>
                </div>
              ) : (
                <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()} aria-describedby={mediaHintId}>
                  <IconImage className="size-4" /> Fayl tanlash
                </Button>
              )}
              <input ref={fileInput} type="file" accept="image/*,video/*" className="hidden" onChange={pickFile} tabIndex={-1} aria-hidden="true" />
              <p id={mediaHintId} className={mediaError ? "mt-1.5 text-xs text-danger" : "mt-1.5 text-xs text-muted"} role={mediaError ? "alert" : undefined}>
                {mediaError || "JPG, PNG yoki MP4 · 50 MB gacha"}
              </p>
            </div>

            <div>
              <p className="mb-1.5 text-sm font-semibold text-text" aria-hidden="true">
                Til
              </p>
              <Segmented<BroadcastLang> label="Til" value={lang} onChange={setLang} options={LANGS.map((value) => ({ value, label: LANG_SHORT[value] }))} />
              <p className="mt-1.5 text-xs text-muted">Foydalanuvchining Telegram tili boʻyicha tanlanadi.</p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/60 px-4 py-3">
              <p className="flex items-center gap-2 text-sm" aria-live="polite">
                <IconUsers className="size-5 text-muted" />
                {audience.loading ? (
                  <Spinner className="size-4" label="Hisoblanmoqda" />
                ) : audience.error ? (
                  <span className="text-danger">Auditoriyani hisoblab boʻlmadi</span>
                ) : (
                  <span>
                    Qabul qiluvchilar: <b className="num text-text">{fmtInt(count)}</b> kishi
                  </span>
                )}
              </p>
              <Button type="submit" disabled={!canSend}>
                <IconSend className="size-4" /> Yuborishga tayyorlash
              </Button>
            </div>
            {count === 0 && (
              <Notice tone="warning">Bu til boʻyicha faol bot foydalanuvchisi yoʻq — xabar hech kimga bormaydi.</Notice>
            )}
          </div>
        </form>
      </CardBody>

      <ConfirmDialog
        open={confirming}
        title="Xabarni yuborishni tasdiqlang"
        confirmLabel={`Ha, ${fmtInt(count)} kishiga yuborish`}
        busy={sending}
        onConfirm={() => void send()}
        onClose={() => setConfirming(false)}
      >
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          <dt className="text-muted">Qabul qiluvchilar</dt>
          <dd className="num font-semibold">{fmtInt(count)} kishi</dd>
          <dt className="text-muted">Til</dt>
          <dd>{LANG_LABEL[lang]}</dd>
          <dt className="text-muted">Media</dt>
          <dd className="truncate">{media ? media.file.name : "yoʻq"}</dd>
        </dl>
        {trimmed && (
          <blockquote className="max-h-48 overflow-y-auto rounded-xl border border-line bg-surface-2/60 p-3 whitespace-pre-wrap">{trimmed}</blockquote>
        )}
        <Notice tone="warning">Yuborish boshlangach uni toʻxtatib boʻlmaydi.</Notice>
      </ConfirmDialog>
    </Card>
  );
}
