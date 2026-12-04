import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n";

/** Re-renders every `ms` while mounted; one timer per list, not per row. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export function slaState(since: string, targetSec: number, now: number) {
  const elapsed = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  const tone = elapsed >= targetSec ? "breach" : elapsed >= targetSec * (2 / 3) ? "warn" : "ok";
  return { elapsed, tone } as const;
}

export function formatElapsed(sec: number) {
  if (sec >= 3600 * 24) return `${Math.floor(sec / 86400)}d`;
  if (sec >= 3600) return `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`;
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

/**
 * Time since a lead or message arrived, against its promise (3 minutes for new leads).
 * Colour, icon and words all change, so it never relies on colour alone. Screen readers
 * get the state, not a number that changes every second.
 */
export function SlaTimer({ since, targetSec, now, className }: { since: string; targetSec: number; now: number; className?: string }) {
  const { t } = useI18n();
  const { elapsed, tone } = slaState(since, targetSec, now);
  const label = formatElapsed(elapsed);
  return (
    <span
      className={cn(
        "num inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-2xs font-semibold",
        tone === "ok" && "bg-success-bg text-success",
        tone === "warn" && "bg-warning-bg text-warning",
        tone === "breach" && "bg-danger-bg text-destructive",
        className,
      )}
      aria-live="off"
    >
      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
      {tone === "breach" ? t("inbox.overdue", undefined, { t: label }) : label}
    </span>
  );
}
