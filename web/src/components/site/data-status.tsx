"use client";

import { useI18n } from "@/i18n/i18n-provider";
import { fill } from "@/i18n/fill";
import { formatStamp } from "@/lib/rates/dates";
import { cn } from "@/lib/cn";
import { useMarket } from "./market-provider";
import { UpdatedStamp } from "./updated-stamp";

// Ma'lumot qachon yangilangani va manbasi. Yangi fayl yuklanmasa — ochiq aytiladi (eski kurs yashirincha ko'rsatilmaydi).
export function DataStatus({ className, tone = "default" }: { className?: string; tone?: "default" | "inverse" }) {
  const { dict } = useI18n();
  const { data, dataStatus, cbu } = useMarket();
  const cbuDate = cbu.USD?.date;
  const muted = tone === "inverse" ? "text-white/80" : "text-muted";
  return (
    <div className={cn("flex flex-col gap-1 text-sm", muted, className)}>
      <UpdatedStamp iso={data.updated} inverse={tone === "inverse"} />
      {cbuDate && (
        <p>
          {dict.rates.cbuDate}:{" "}
          <time dateTime={cbuDate} className={cn("num font-medium", tone === "inverse" ? "text-white" : "text-text")}>
            {formatStamp(cbuDate)}
          </time>
        </p>
      )}
      {data.source && <p>{fill(dict.rates.sourceBanks, { source: data.source })}</p>}
      {dataStatus === "failed" && (
        <p role="status" className={tone === "inverse" ? "text-[#f0c35a]" : "text-warning"}>
          {dict.rates.stale}
        </p>
      )}
    </div>
  );
}
