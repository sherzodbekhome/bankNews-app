"use client";

import { useState, type FormEvent } from "react";
import { adminApi } from "@/lib/admin/api";
import { errorText } from "@/lib/admin/errors";
import { fmtDateTime, fmtInt, tashkentInputValue } from "@/lib/admin/format";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "../confirm-dialog";

// Telegram chegaralari: xabar 4096, rasm izohi 1024 belgi. Backend 60 kungacha oldinga rejalashtiradi.
const TEXT_MAX = 4096;
const CAPTION_MAX = 1024;
const MAX_AHEAD_MS = 60 * 24 * 3600 * 1000;

type Mode = "schedule" | "now";
type Errors = Partial<Record<"text" | "photo" | "sendAt", string>>;

// datetime-local qiymati Toshkent vaqti sifatida (+05:00, yozgi vaqt yo'q) — solishtirish uchun
function tashkentToDate(value: string): Date | null {
  const date = new Date(`${value}:00+05:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function NewPostForm({ onCreated }: { onCreated: () => void }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [mode, setMode] = useState<Mode>("schedule");
  const [sendAt, setSendAt] = useState(() => tashkentInputValue(new Date(Date.now() + 3600_000)));
  const [errors, setErrors] = useState<Errors>({});
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const limit = photoUrl.trim() ? CAPTION_MAX : TEXT_MAX;

  const validate = (): Errors => {
    const next: Errors = {};
    const trimmed = text.trim();
    if (!trimmed) next.text = "Matn yozing.";
    else if (trimmed.length > limit) next.text = `Matn ${fmtInt(limit)} belgidan oshmasin.`;
    const url = photoUrl.trim();
    if (url && !/^https:\/\/\S+$/.test(url)) next.photo = "Havola https:// bilan boshlanishi kerak.";
    if (mode === "schedule") {
      const when = tashkentToDate(sendAt);
      const now = Date.now();
      if (!when) next.sendAt = "Sana va vaqtni tanlang.";
      else if (when.getTime() < now) next.sendAt = "Bu vaqt oʻtib ketgan.";
      else if (when.getTime() > now + MAX_AHEAD_MS) next.sendAt = "Koʻpi bilan 60 kun oldinga rejalashtirish mumkin.";
    }
    return next;
  };

  const create = async () => {
    setBusy(true);
    try {
      const result = await adminApi.createChannelPost({
        text: text.trim(),
        photo_url: photoUrl.trim() || null,
        send_at: mode === "schedule" ? sendAt : null,
      });
      if (result.status === "sent") toast("Post kanalga yuborildi", "success");
      else if (result.status === "failed") toast("Post yuborilmadi — sababi roʻyxatda koʻrsatilgan", "danger");
      else toast(mode === "schedule" ? `Rejalashtirildi: ${fmtDateTime(tashkentToDate(sendAt)?.toISOString())}` : "Navbatga qoʻyildi", "success");
      setText("");
      setPhotoUrl("");
      setConfirming(false);
      onCreated();
    } catch (error) {
      toast(errorText(error), "danger");
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;
    if (mode === "now") setConfirming(true);
    else void create();
  };

  return (
    <Card>
      <CardHeader title="Yangi post" description="Kanalga hozir yoki belgilangan vaqtda yuboriladi. HTML teglar (<b>, <i>, <a>) ishlaydi." />
      <CardBody>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field
            label="Matn"
            error={errors.text}
            hint={
              <>
                <span className="num">{fmtInt(text.length)}</span> / <span className="num">{fmtInt(limit)}</span>
              </>
            }
          >
            {(props) => <Textarea {...props} value={text} onChange={(e) => setText(e.target.value)} rows={5} />}
          </Field>
          <Field label="Rasm havolasi (ixtiyoriy)" error={errors.photo} hint="https://… — rasm bilan izoh 1024 belgigacha">
            {(props) => (
              <Input {...props} type="url" inputMode="url" value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} placeholder="https://" />
            )}
          </Field>
          <div className="space-y-3">
            <Segmented<Mode>
              label="Qachon yuborilsin"
              value={mode}
              onChange={setMode}
              options={[
                { value: "schedule", label: "Rejalashtirish" },
                { value: "now", label: "Hozir yuborish" },
              ]}
            />
            {mode === "schedule" && (
              <Field label="Yuborish vaqti (Toshkent)" error={errors.sendAt}>
                {(props) => <Input {...props} type="datetime-local" value={sendAt} onChange={(e) => setSendAt(e.target.value)} className="max-w-xs" />}
              </Field>
            )}
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={busy && !confirming}>
              {mode === "now" ? "Yuborishga tayyorlash" : "Rejalashtirish"}
            </Button>
          </div>
        </form>
      </CardBody>
      <ConfirmDialog
        open={confirming}
        title="Kanalga hozir yuborilsinmi?"
        confirmLabel="Ha, yuborish"
        busy={busy}
        onConfirm={() => void create()}
        onClose={() => setConfirming(false)}
      >
        <p>Post darhol kanalga chiqadi — uni panel orqali qaytarib olib boʻlmaydi.</p>
        <blockquote className="max-h-48 overflow-y-auto rounded-xl border border-line bg-surface-2/60 p-3 whitespace-pre-wrap">{text.trim()}</blockquote>
      </ConfirmDialog>
    </Card>
  );
}
