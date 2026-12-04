import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Info } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EmptyState, ErrorState, LoadingRows, PageHeader } from "@/components/crm/States";
import { formatElapsed } from "@/components/crm/SlaTimer";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTeamDirectory } from "@/hooks/useTeamDirectory";
import { useI18n } from "@/i18n";
import { groupBy, summarize, type ReportLead } from "@/lib/reportMath";
import { cn } from "@/lib/utils";

type Days = 7 | 30 | 90;

async function loadLeads(sinceIso: string): Promise<ReportLead[]> {
  const out: ReportLead[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("leads")
      .select("id, created_at, answered_at, assigned_to, status, source")
      .gte("created_at", sinceIso)
      .order("created_at")
      .order("id")
      .range(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

async function countCalls(sinceIso: string) {
  const [human, ai] = await Promise.all([
    supabase.from("activities").select("id", { count: "exact", head: true }).eq("type", "call").gte("created_at", sinceIso),
    supabase.from("ai_channel_interactions").select("id", { count: "exact", head: true }).neq("channel", "whatsapp").gte("created_at", sinceIso),
  ]);
  if (human.error) throw human.error;
  if (ai.error) throw ai.error;
  return (human.count ?? 0) + (ai.count ?? 0);
}

function Kpi({ label, value, how }: { label: string; value: string; how: string }) {
  return (
    <div className="bg-card p-4">
      <p className="flex items-center gap-1 text-xs text-muted-foreground">
        {label}
        <span title={how} className="inline-flex" aria-label={how}>
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </p>
      <p className="num mt-1 text-3xl font-semibold">{value}</p>
    </div>
  );
}

/** Reports from real data only: no sample numbers, and every figure says how it is measured. */
export default function Reports() {
  const { t, formatNumber } = useI18n();
  const { user, isAdmin, isManager } = useAuth();
  const { nameOf } = useTeamDirectory();
  const [days, setDays] = useState<Days>(30);
  const [scope, setScope] = useState<"mine" | "team">(isAdmin || isManager ? "team" : "mine");
  const since = useMemo(() => new Date(Date.now() - days * 86400000).toISOString(), [days]);

  const data = useQuery({
    queryKey: ["reports", days, user?.id],
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: async () => ({ leads: await loadLeads(since), calls: await countCalls(since) }),
  });

  const leads = useMemo(() => {
    const all = data.data?.leads ?? [];
    return scope === "mine" ? all.filter((l) => l.assigned_to === user?.id) : all;
  }, [data.data, scope, user?.id]);
  const s = summarize(leads);
  const pct = (v: number | null) => (v == null ? "—" : `${formatNumber(Math.round(v))}%`);

  const sources = [...groupBy(leads, (l) => l.source || "Other")].map(([k, v]) => ({ k, n: v.length, s: summarize(v) })).sort((a, b) => b.n - a.n);
  const maxSource = Math.max(1, ...sources.map((x) => x.n));
  const agents = [...groupBy(leads, (l) => l.assigned_to ?? "")]
    .map(([k, v]) => ({ id: k, s: summarize(v) }))
    .sort((a, b) => (b.s.withinSlaPct ?? -1) - (a.s.withinSlaPct ?? -1));

  return (
    <AppLayout pageTitle={t("reports.title")}>
      <div className="space-y-5">
        <PageHeader
          title={t("reports.title")}
          actions={
            <>
              {(isAdmin || isManager) && (
                <div className="flex rounded-lg bg-secondary p-0.5" role="group" aria-label={t("reports.title")}>
                  {(["mine", "team"] as const).map((k) => (
                    <button key={k} type="button" aria-pressed={scope === k} onClick={() => setScope(k)} className="h-8 rounded-md px-3 text-sm text-text-2 aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm">
                      {t(`reports.${k}`)}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex rounded-lg bg-secondary p-0.5" role="group" aria-label={t("reports.period")}>
                {([7, 30, 90] as Days[]).map((d) => (
                  <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className="h-8 rounded-md px-3 text-sm text-text-2 aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm">
                    {t(`reports.d${d}`)}
                  </button>
                ))}
              </div>
            </>
          }
        />

        {data.isLoading ? (
          <LoadingRows rows={6} />
        ) : data.error ? (
          <ErrorState error={data.error} onRetry={() => void data.refetch()} />
        ) : leads.length === 0 ? (
          <EmptyState icon={BarChart3} title={t("reports.emptyTitle")} body={t("reports.emptyBody")} />
        ) : (
          <>
            <p className="text-2xl font-semibold leading-tight">
              {t("reports.finding", undefined, { pct: pct(s.withinSlaPct) })}
            </p>
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3 lg:grid-cols-5">
              <Kpi label={t("reports.leads")} value={formatNumber(s.leads)} how={t("reports.howLeads")} />
              <Kpi label={t("reports.median")} value={s.medianReplySec == null ? "—" : formatElapsed(Math.round(s.medianReplySec))} how={t("reports.howMedian")} />
              <Kpi label={t("reports.within")} value={pct(s.withinSlaPct)} how={t("reports.howWithin")} />
              <Kpi label={t("reports.contacted")} value={pct(s.contactedPct)} how={t("reports.howContacted")} />
              <Kpi label={t("reports.calls")} value={formatNumber(data.data?.calls ?? 0)} how={t("reports.howCalls")} />
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <section className="rounded-xl border bg-card p-4" aria-labelledby="src-h">
                <h2 id="src-h" className="mb-3 text-base font-semibold">{t("reports.bySource")}</h2>
                <ul className="space-y-2.5">
                  {sources.map((x) => (
                    <li key={x.k} className="grid grid-cols-[110px_minmax(0,1fr)_auto] items-center gap-3 text-sm">
                      <span className="truncate">{t(`source.${x.k}`, x.k)}</span>
                      <span className="h-2.5 rounded-full bg-secondary">
                        <span className="block h-full rounded-full bg-primary" style={{ width: `${(x.n / maxSource) * 100}%` }} />
                      </span>
                      <span className="num w-24 text-end text-text-2">
                        {formatNumber(x.n)} · {pct(x.s.withinSlaPct)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>

              {scope === "team" && (
                <section className="overflow-hidden rounded-xl border bg-card" aria-labelledby="ag-h">
                  <h2 id="ag-h" className="px-4 pt-4 text-base font-semibold">{t("reports.agents")}</h2>
                  <div className="overflow-x-auto">
                    <table className="mt-2 w-full text-sm">
                      <thead>
                        <tr className="border-b text-xs text-text-2 [&>th]:px-4 [&>th]:py-2 [&>th]:font-medium">
                          <th className="text-start">{t("reports.agent")}</th>
                          <th className="text-end">{t("reports.leads")}</th>
                          <th className="text-end">{t("reports.median")}</th>
                          <th className="text-end">{t("reports.within")}</th>
                          <th className="text-end">{t("reports.won")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {agents.map((a) => (
                          <tr key={a.id || "none"} className="border-b last:border-0 [&>td]:px-4 [&>td]:py-2.5">
                            <td>{a.id ? nameOf(a.id) ?? "—" : t("reports.unassigned")}</td>
                            <td className="num text-end">{formatNumber(a.s.leads)}</td>
                            <td className="num text-end">{a.s.medianReplySec == null ? "—" : formatElapsed(Math.round(a.s.medianReplySec))}</td>
                            <td className={cn("num text-end", (a.s.withinSlaPct ?? 0) < 80 && "font-medium text-destructive")}>{pct(a.s.withinSlaPct)}</td>
                            <td className="num text-end">{formatNumber(a.s.won)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}
