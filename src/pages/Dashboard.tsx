import { useMemo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, CalendarClock, Info, LayoutDashboard, UserPlus } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EmptyState, ErrorState, LoadingRows, PageHeader } from "@/components/crm/States";
import { SlaTimer, formatElapsed, useNow } from "@/components/crm/SlaTimer";
import { StatusPill } from "@/components/crm/StatusPill";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useOpenAlerts } from "@/hooks/useSystemHealth";
import { useTeamDirectory } from "@/hooks/useTeamDirectory";
import { useVisibleInterval } from "@/hooks/useVisibleInterval";
import { useI18n } from "@/i18n";
import { NEW_LEAD_SLA_SEC } from "@/lib/inboxPatch";
import { countCalls, loadLeads } from "@/lib/reportData";
import { groupBy, summarize } from "@/lib/reportMath";
import { dubaiDayStart, dubaiMonthStart, pipeline, stageCounts, type DashboardDeal } from "@/lib/dashboardMath";
import { cn } from "@/lib/utils";

const LIST = 6;

interface LeadRow {
  id: string;
  full_name: string;
  source: string;
  status: string;
  created_at: string;
  assigned_to: string | null;
}

/**
 * Home overview from real data only. Agents see their own work; managers and admins see
 * the team. Row-level security still decides what each person can read.
 */
async function loadDashboard(me: string, team: boolean) {
  const now = new Date();
  const since30 = new Date(now.getTime() - 30 * 86400_000).toISOString();
  const today = dubaiDayStart(now).toISOString();
  const nowIso = now.toISOString();

  let waiting = supabase
    .from("leads")
    .select("id, full_name, source, status, created_at, assigned_to", { count: "exact" })
    .eq("status", "New")
    .is("answered_at", null)
    .order("created_at", { ascending: true })
    .limit(LIST);
  if (!team) waiting = waiting.or(`assigned_to.is.null,assigned_to.eq.${me}`);

  let latest = supabase.from("leads").select("id, full_name, source, status, created_at, assigned_to").order("created_at", { ascending: false }).limit(LIST);
  if (!team) latest = latest.eq("assigned_to", me);

  let overdue = supabase
    .from("callbacks")
    .select("id, callback_time, lead:leads(id, full_name)", { count: "exact" })
    .eq("completed", false)
    .lt("callback_time", nowIso)
    .order("callback_time", { ascending: true })
    .limit(LIST);
  if (!team) overdue = overdue.eq("created_by", me);

  let deals = supabase.from("deals").select("stage, value_aed, stage_changed_at, owner_id").limit(5000);
  if (!team) deals = deals.eq("owner_id", me);

  const [leads30, calls, w, l, o, d] = await Promise.all([loadLeads(since30), countCalls(today), waiting, latest, overdue, deals]);
  for (const r of [w, l, o, d]) if (r.error) throw r.error;

  return {
    leads30: team ? leads30 : leads30.filter((x) => x.assigned_to === me),
    callsToday: calls,
    waiting: (w.data ?? []) as LeadRow[],
    waitingCount: w.count ?? 0,
    latest: (l.data ?? []) as LeadRow[],
    overdue: (o.data ?? []) as Array<{ id: string; callback_time: string; lead: { id: string; full_name: string } | null }>,
    overdueCount: o.count ?? 0,
    deals: (d.data ?? []) as DashboardDeal[],
  };
}

function Kpi({ label, value, sub, how, tone, to }: { label: string; value: string; sub?: string; how: string; tone?: "bad"; to?: string }) {
  const body = (
    <>
      <p className="flex items-center gap-1 text-xs text-muted-foreground">
        {label}
        <span title={how} className="inline-flex" aria-label={how}>
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </p>
      <p className={cn("num mt-1 text-2xl font-semibold", tone === "bad" && "text-destructive")}>{value}</p>
      {sub && <p className="num mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </>
  );
  return to ? (
    <Link to={to} className="block bg-card p-4 transition-colors hover:bg-secondary/60">
      {body}
    </Link>
  ) : (
    <div className="bg-card p-4">{body}</div>
  );
}

function Panel({ id, title, action, children, className }: { id: string; title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-xl border bg-card p-4", className)} aria-labelledby={id}>
      <div className="mb-3 flex items-center gap-2">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        {action && <div className="ms-auto">{action}</div>}
      </div>
      {children}
    </section>
  );
}

function Bars({ rows, label }: { rows: Array<{ key: string; label: string; n: number }>; label: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[110px_minmax(0,1fr)_auto] items-center gap-3 text-sm">
          <span className="truncate">{r.label}</span>
          <span className="h-2.5 rounded-full bg-secondary">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${(r.n / max) * 100}%` }} />
          </span>
          <span className="num w-12 text-end text-text-2">{label(r.n)}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Dashboard() {
  const { t, tn, formatNumber, formatAED, formatRelative } = useI18n();
  const { user, isAdmin, isManager } = useAuth();
  const team = isAdmin || isManager;
  const { nameOf } = useTeamDirectory();
  const now = useNow(1000);
  const alerts = useOpenAlerts(team);

  const data = useQuery({
    queryKey: ["dashboard", user?.id, team],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: () => loadDashboard(user!.id, team),
  });
  useVisibleInterval(() => void data.refetch(), user ? 60_000 : null);

  const view = useMemo(() => {
    if (!data.data) return null;
    const today = dubaiDayStart().getTime();
    const month = dubaiMonthStart();
    const leads30 = data.data.leads30;
    const todays = leads30.filter((l) => new Date(l.created_at).getTime() >= today);
    const monthLeads = leads30.filter((l) => new Date(l.created_at) >= month);
    const sources = [...groupBy(leads30, (l) => l.source || "Other")]
      .map(([k, v]) => ({ key: k, label: t(`source.${k}`, k), n: v.length }))
      .sort((a, b) => b.n - a.n)
      .slice(0, 6);
    const stages = stageCounts(leads30).map((s) => ({ key: s.status, label: t(`status.${s.status.toLowerCase()}`, s.status), n: s.n }));
    const agents = [...groupBy(monthLeads, (l) => l.assigned_to ?? "")]
      .filter(([id]) => id)
      .map(([id, v]) => ({ id, s: summarize(v) }))
      .sort((a, b) => b.s.won - a.s.won || (b.s.withinSlaPct ?? -1) - (a.s.withinSlaPct ?? -1))
      .slice(0, 5);
    return { today: summarize(todays), pipe: pipeline(data.data.deals, month), sources, stages, agents };
  }, [data.data, t]);

  const pct = (v: number | null) => (v == null ? "—" : `${formatNumber(Math.round(v))}%`);
  const openAlerts = alerts.data ?? [];

  return (
    <AppLayout pageTitle={t("dash.title")}>
      <div className="space-y-5">
        <PageHeader title={t("dash.title")} meta={team ? t("dash.scopeTeam") : t("dash.scopeMine")} />

        {data.isLoading ? (
          <LoadingRows rows={6} />
        ) : data.error ? (
          <ErrorState error={data.error} onRetry={() => void data.refetch()} />
        ) : !data.data || !view ? (
          <EmptyState icon={LayoutDashboard} title={t("reports.emptyTitle")} body={t("reports.emptyBody")} />
        ) : (
          <>
            {team && openAlerts.length > 0 && (
              <Link
                to="/settings/system-health"
                className="flex items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm hover:bg-destructive/10"
              >
                <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{tn("dash.alerts", openAlerts.length)}</span>{" "}
                  <span className="text-muted-foreground">{openAlerts[0].title}</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
              </Link>
            )}

            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3 xl:grid-cols-6">
              <Kpi label={t("dash.newToday")} value={formatNumber(view.today.leads)} how={t("dash.howNewToday")} />
              <Kpi
                label={t("dash.waiting")}
                value={formatNumber(data.data.waitingCount)}
                how={t("dash.howWaiting")}
                tone={data.data.waitingCount > 0 ? "bad" : undefined}
                to="/inbox"
              />
              <Kpi
                label={t("reports.median")}
                value={view.today.medianReplySec == null ? "—" : formatElapsed(Math.round(view.today.medianReplySec))}
                sub={t("dash.today")}
                how={t("reports.howMedian")}
              />
              <Kpi label={t("reports.within")} value={pct(view.today.withinSlaPct)} sub={t("dash.today")} how={t("reports.howWithin")} />
              <Kpi
                label={t("dash.pipeline")}
                value={formatAED(view.pipe.openValue, true)}
                sub={tn("dash.openDeals", view.pipe.openCount)}
                how={t("dash.howPipeline")}
                to="/deals"
              />
              <Kpi
                label={t("dash.wonMonth")}
                value={formatAED(view.pipe.wonValue, true)}
                sub={tn("dash.deals", view.pipe.wonCount)}
                how={t("dash.howWon")}
                to="/deals"
              />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <Panel
                id="dash-waiting"
                title={t("dash.needsReply")}
                action={
                  <Link to="/inbox" className="text-sm text-primary hover:underline">
                    {t("dash.openInbox")}
                  </Link>
                }
              >
                {data.data.waiting.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("dash.noneWaiting")}</p>
                ) : (
                  <ul className="divide-y">
                    {data.data.waiting.map((l) => (
                      <li key={l.id}>
                        <Link to={`/leads/${l.id}`} className="flex items-center gap-3 py-2 text-sm hover:underline">
                          <UserPlus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                          <span className="min-w-0 flex-1 truncate font-medium">{l.full_name}</span>
                          <span className="hidden truncate text-xs text-muted-foreground sm:inline">{t(`source.${l.source}`, l.source)}</span>
                          <SlaTimer since={l.created_at} targetSec={NEW_LEAD_SLA_SEC} now={now} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>

              <Panel id="dash-callbacks" title={t("dash.overdueCallbacks", undefined, { count: formatNumber(data.data.overdueCount) })}>
                {data.data.overdue.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("dash.noneOverdue")}</p>
                ) : (
                  <ul className="divide-y">
                    {data.data.overdue.map((c) => (
                      <li key={c.id}>
                        <Link to={c.lead ? `/leads/${c.lead.id}` : "/calendar"} className="flex items-center gap-3 py-2 text-sm hover:underline">
                          <CalendarClock className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                          <span className="min-w-0 flex-1 truncate font-medium">{c.lead?.full_name ?? "—"}</span>
                          <span className="text-xs text-muted-foreground">{formatRelative(c.callback_time)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>

              <Panel id="dash-sources" title={t("dash.bySource")}>
                {view.sources.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("reports.emptyBody")}</p>
                ) : (
                  <Bars rows={view.sources} label={formatNumber} />
                )}
              </Panel>

              <Panel id="dash-stages" title={t("dash.byStage")}>
                <Bars rows={view.stages} label={formatNumber} />
              </Panel>

              {team && (
                <Panel
                  id="dash-agents"
                  title={t("dash.topAgents")}
                  action={
                    <Link to="/reports" className="text-sm text-primary hover:underline">
                      {t("nav.reports")}
                    </Link>
                  }
                >
                  {view.agents.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("reports.emptyBody")}</p>
                  ) : (
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-xs text-text-2 [&>th]:py-2 [&>th]:font-medium">
                          <th className="text-start">{t("reports.agent")}</th>
                          <th className="text-end">{t("reports.leads")}</th>
                          <th className="text-end">{t("reports.within")}</th>
                          <th className="text-end">{t("reports.won")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {view.agents.map((a) => (
                          <tr key={a.id} className="border-b last:border-0 [&>td]:py-2">
                            <td className="truncate">{nameOf(a.id) ?? "—"}</td>
                            <td className="num text-end">{formatNumber(a.s.leads)}</td>
                            <td className={cn("num text-end", (a.s.withinSlaPct ?? 0) < 80 && "font-medium text-destructive")}>{pct(a.s.withinSlaPct)}</td>
                            <td className="num text-end">{formatNumber(a.s.won)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </Panel>
              )}

              <Panel
                id="dash-latest"
                title={t("dash.latest")}
                className={team ? undefined : "lg:col-span-2"}
                action={
                  <Link to="/leads" className="text-sm text-primary hover:underline">
                    {t("nav.leads")}
                  </Link>
                }
              >
                {data.data.latest.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("reports.emptyBody")}</p>
                ) : (
                  <ul className="divide-y">
                    {data.data.latest.map((l) => (
                      <li key={l.id}>
                        <Link to={`/leads/${l.id}`} className="flex items-center gap-3 py-2 text-sm hover:underline">
                          <span className="min-w-0 flex-1 truncate font-medium">{l.full_name}</span>
                          <StatusPill status={l.status} />
                          <span className="w-20 shrink-0 text-end text-xs text-muted-foreground">{formatRelative(l.created_at)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>

            <p className="text-xs text-muted-foreground">
              {t("dash.footnote", undefined, { calls: formatNumber(data.data.callsToday) })}
            </p>
          </>
        )}
      </div>
    </AppLayout>
  );
}
