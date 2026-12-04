import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** Says why something is empty and offers the next step. */
export function EmptyState({ icon: Icon, title, body, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center gap-2 px-4 py-12 text-center", className)}>
      <span className="mb-1 flex h-11 w-11 items-center justify-center rounded-xl bg-secondary text-text-2" aria-hidden="true">
        <Icon className="h-5 w-5" />
      </span>
      <h2 className="text-base font-semibold">{title}</h2>
      {body && <p className="max-w-sm text-sm text-muted-foreground">{body}</p>}
      {action && <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  error?: unknown;
  onRetry?: () => void;
  className?: string;
}

/** Inline error for one panel; the rest of the page keeps working. */
export function ErrorState({ title, error, onRetry, className }: ErrorStateProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const detail = error instanceof Error ? error.message : error ? String((error as { message?: string }).message ?? error) : "";
  return (
    <div role="alert" className={cn("flex flex-wrap items-start gap-3 rounded-lg bg-danger-bg p-4 text-destructive", className)}>
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title ?? t("common.errorTitle")}</p>
        <p className="text-sm text-foreground">{t("common.errorBody")}</p>
        {detail && (
          <button
            type="button"
            className="mt-1 text-xs text-link underline-offset-4 hover:underline"
            onClick={() => {
              void navigator.clipboard?.writeText(detail).then(() => setCopied(true));
            }}
          >
            {copied ? t("common.copied") : t("common.copyDetails")}
          </button>
        )}
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {t("common.retry")}
        </Button>
      )}
    </div>
  );
}

/** Skeleton rows that match a list layout. After 10 seconds it says it is still loading. */
export function LoadingRows({ rows = 6, className }: { rows?: number; className?: string }) {
  const { t } = useI18n();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 10_000);
    return () => clearTimeout(id);
  }, []);
  return (
    <div className={cn("divide-y divide-border", className)} aria-busy="true" aria-label={t("common.loading")} role="status">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <Skeleton className="h-8 w-8 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
      ))}
      {slow && <p className="px-4 py-3 text-sm text-muted-foreground">{t("common.stillLoading")}</p>}
    </div>
  );
}

/** Page title row: one h1, optional count and actions at the end. */
export function PageHeader({ title, meta, actions, className }: { title: string; meta?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", className)}>
      <h1 className="text-xl font-semibold">{title}</h1>
      {meta && <span className="text-sm text-muted-foreground">{meta}</span>}
      {actions && <div className="ms-auto flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
