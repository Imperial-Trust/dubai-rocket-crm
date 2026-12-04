import { type ReactNode } from "react";
import { Activity, CheckCircle2, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { SettingsTabs } from "@/components/layout/SectionTabs";
import { EmptyState, ErrorState, LoadingRows } from "@/components/crm/States";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { useJobHealth, useOpenAlerts, useResolveAlert, type SystemAlert } from "@/hooks/useSystemHealth";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n";

const pill = "inline-flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-2xs font-medium";
const tones = {
  ok: "bg-success-bg text-success",
  warning: "bg-warning-bg text-warning",
  critical: "bg-danger-bg text-destructive",
  info: "bg-secondary text-text-2",
  none: "bg-secondary text-text-2",
} as const;

/** Dot plus label, so status never relies on colour alone. */
function Pill({ tone, children }: { tone: keyof typeof tones; children: ReactNode }) {
  return (
    <span className={cn(pill, tones[tone])}>
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

function Section({ id, title, intro, children }: { id: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3 rounded-xl border bg-card p-5">
      <div>
        <h2 id={id} className="text-base font-semibold">{title}</h2>
        {intro && <p className="text-sm text-muted-foreground">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

function formatDuration(ms: number | null) {
  if (ms == null) return "—";
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** Settings > System health: scheduled job runs and open alerts. Admins and managers; admins resolve. */
export default function SystemHealth() {
  const { t, formatDate, formatRelative, formatNumber } = useI18n();
  const { isAdmin, isManager } = useAuth();
  const canSee = isAdmin || isManager;
  const jobs = useJobHealth(canSee);
  const alerts = useOpenAlerts(canSee);
  const resolve = useResolveAlert();

  const fullDate = (d: string) => formatDate(d, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const jobLabel = (job: string) => t(`sh.job.${job}`, job);
  const alertTitle = (a: SystemAlert) => t(`sh.alert.${a.title}`, a.title);

  const doResolve = async (a: SystemAlert) => {
    try {
      await resolve.mutateAsync(a.id);
      toast.success(t("sh.resolved"));
    } catch {
      toast.error(t("sh.resolveFailed"));
    }
  };

  const jobsBody = () => {
    if (jobs.isLoading) return <LoadingRows rows={5} />;
    if (jobs.error) return <ErrorState error={jobs.error} onRetry={() => void jobs.refetch()} />;
    const rows = jobs.data ?? [];
    if (!rows.some((r) => r.lastRun)) {
      return <EmptyState icon={Activity} title={t("sh.noRunsTitle")} body={t("sh.noRunsBody")} />;
    }
    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("sh.colJob")}</TableHead>
            <TableHead>{t("sh.colLastRun")}</TableHead>
            <TableHead>{t("sh.colStatus")}</TableHead>
            <TableHead className="text-end">{t("sh.colDuration")}</TableHead>
            <TableHead className="whitespace-nowrap text-end">{t("sh.colFailures")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ job, lastRun, failures24h }) => (
            <TableRow key={job}>
              <TableCell>
                <div className="font-medium">{jobLabel(job)}</div>
                <div className="text-xs text-muted-foreground" dir="ltr">{job}</div>
              </TableCell>
              <TableCell>
                {lastRun ? (
                  <time dateTime={lastRun.started_at} title={fullDate(lastRun.started_at)}>{formatRelative(lastRun.started_at)}</time>
                ) : (
                  <span className="text-muted-foreground">{t("sh.never")}</span>
                )}
              </TableCell>
              <TableCell>
                {lastRun ? (
                  <div className="space-y-1">
                    <Pill tone={lastRun.status === "ok" ? "ok" : "critical"}>{t(lastRun.status === "ok" ? "sh.statusOk" : "sh.statusError")}</Pill>
                    {lastRun.status === "error" && lastRun.error && (
                      <p className="max-w-xs break-words text-xs text-muted-foreground" dir="auto">{lastRun.error}</p>
                    )}
                  </div>
                ) : (
                  <Pill tone="none">{t("sh.statusNone")}</Pill>
                )}
              </TableCell>
              <TableCell className="num whitespace-nowrap text-end">{formatDuration(lastRun?.duration_ms ?? null)}</TableCell>
              <TableCell className={cn("num text-end", failures24h > 0 && "font-semibold text-destructive")}>{formatNumber(failures24h)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  };

  const alertsBody = () => {
    if (alerts.isLoading) return <LoadingRows rows={3} />;
    if (alerts.error) return <ErrorState error={alerts.error} onRetry={() => void alerts.refetch()} />;
    const rows = alerts.data ?? [];
    if (!rows.length) return <EmptyState icon={CheckCircle2} title={t("sh.noAlertsTitle")} body={t("sh.noAlertsBody")} />;
    return (
      <ul className="divide-y divide-border">
        {rows.map((a) => (
          <li key={a.id} className="flex flex-wrap items-start gap-3 py-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={a.severity}>{t(`sh.severity.${a.severity}`)}</Pill>
                <span className="font-medium">{alertTitle(a)}</span>
                <span className="text-sm text-muted-foreground">· {jobLabel(a.source)}</span>
              </div>
              {a.detail && <p className="break-words text-sm" dir="auto">{a.detail}</p>}
              <p className="text-xs text-muted-foreground">
                {t("sh.alertMeta", undefined, {
                  first: fullDate(a.created_at),
                  last: formatRelative(a.last_seen_at),
                  count: formatNumber(a.occurrences),
                })}
              </p>
            </div>
            {isAdmin && (
              <Button
                variant="secondary"
                size="sm"
                disabled={resolve.isPending && resolve.variables === a.id}
                onClick={() => void doResolve(a)}
                aria-label={`${t("sh.resolve")}: ${alertTitle(a)} (${jobLabel(a.source)})`}
              >
                {t("sh.resolve")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    );
  };

  return (
    <AppLayout pageTitle={t("settings.systemHealth")}>
      <SettingsTabs />
      <div className="max-w-5xl space-y-5">
        {!canSee ? (
          <EmptyState icon={ShieldOff} title={t("sh.noAccess")} />
        ) : (
          <>
            <Section id="sh-alerts" title={t("sh.alerts")} intro={isAdmin ? t("sh.alertsIntroAdmin") : t("sh.alertsIntro")}>
              {alertsBody()}
            </Section>
            <Section id="sh-jobs" title={t("sh.jobs")} intro={t("sh.jobsIntro")}>
              {jobsBody()}
            </Section>
          </>
        )}
      </div>
    </AppLayout>
  );
}
