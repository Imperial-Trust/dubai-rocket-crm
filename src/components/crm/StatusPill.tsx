import { cn } from "@/lib/utils";
import { statusTone, toneClasses } from "@/lib/status";
import { useI18n } from "@/i18n";

interface StatusPillProps {
  status: string | null | undefined;
  doNotContact?: boolean;
  className?: string;
}

/** Status shown as a dot plus a label, so it never relies on colour alone. */
export function StatusPill({ status, doNotContact, className }: StatusPillProps) {
  const { t } = useI18n();
  const tone = statusTone(status, { doNotContact });
  const label = doNotContact ? t("status.doNotContact") : t(`status.${(status ?? "Unknown").toLowerCase().replace(/\s+/g, "")}`, status ?? "Unknown");
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-2xs",
        toneClasses[tone],
        className,
      )}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}
