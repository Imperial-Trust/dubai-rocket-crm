import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CalendarClock, Columns3, Handshake, List, MoreHorizontal, Plus } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EmptyState, ErrorState, LoadingRows, PageHeader } from "@/components/crm/States";
import { DealDialog } from "@/components/deals/DealDialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DEAL_STAGES, useDealWrites, useDeals, usePrivileged, type Deal, type DealStage } from "@/hooks/useCrmTables";
import { useAuth } from "@/hooks/useAuth";
import { useIsMobile } from "@/hooks/use-mobile";
import { useTeamDirectory } from "@/hooks/useTeamDirectory";
import { useI18n } from "@/i18n";
import { getInitials } from "@/lib/format";
import { cn } from "@/lib/utils";

const OPEN: DealStage[] = ["viewing", "offer", "negotiation", "reservation", "transfer"];
const tone: Record<DealStage, string> = {
  viewing: "text-status-viewing bg-status-viewing-bg",
  offer: "text-status-viewing bg-status-viewing-bg",
  negotiation: "text-status-negotiation bg-status-negotiation-bg",
  reservation: "text-status-negotiation bg-status-negotiation-bg",
  transfer: "text-status-negotiation bg-status-negotiation-bg",
  won: "text-status-won bg-status-won-bg",
  lost: "text-status-lost bg-status-lost-bg",
};

const commission = (d: Deal) => ((d.value_aed ?? 0) * (d.commission_pct ?? 0)) / 100;
const daysIn = (d: Deal) => Math.floor((Date.now() - new Date(d.stage_changed_at).getTime()) / 86400000);

export default function Deals() {
  const { t, tn, formatAED, formatDate } = useI18n();
  const { user } = useAuth();
  const privileged = usePrivileged();
  const isMobile = useIsMobile();
  const { nameOf } = useTeamDirectory();
  const deals = useDeals();
  const { update } = useDealWrites();
  const [view, setView] = useState<"board" | "table">(isMobile ? "table" : "board");
  const [scope, setScope] = useState<"mine" | "everyone">(privileged ? "everyone" : "mine");
  const [type, setType] = useState("all");
  const [showLost, setShowLost] = useState(false);
  const [editing, setEditing] = useState<Deal | null>(null);
  const [creating, setCreating] = useState(false);

  const rows = useMemo(
    () =>
      (deals.data ?? []).filter((d) => (scope === "mine" ? d.owner_id === user?.id : true) && (type === "all" || d.deal_type === type)),
    [deals.data, scope, type, user?.id],
  );
  const stages: DealStage[] = [...OPEN, "won", ...(showLost ? (["lost"] as DealStage[]) : [])];
  const open = rows.filter((d) => OPEN.includes(d.stage as DealStage));
  const monthEnd = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).toISOString().slice(0, 10);
  const closing = open.filter((d) => d.expected_close && d.expected_close <= monthEnd);
  const stalled = open.filter((d) => daysIn(d) > 30);

  const move = (d: Deal, stage: DealStage) => {
    if (stage === "lost") return setEditing({ ...d, stage: "lost" });
    update
      .mutateAsync({ id: d.id, patch: { stage } })
      .then(() => toast.success(`${d.title} → ${t(`deals.stage.${stage}`)}`))
      .catch((e: Error) => toast.error(e.message));
  };

  const moveMenu = (d: Deal) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`${t("deals.moveTo")}: ${d.title}`} onClick={(e) => e.stopPropagation()}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel>{t("deals.moveTo")}</DropdownMenuLabel>
        {DEAL_STAGES.filter((s) => s !== d.stage && s !== "lost").map((s) => (
          <DropdownMenuItem key={s} onClick={() => move(d, s)}>
            {t(`deals.stage.${s}`)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive" onClick={() => move(d, "lost")}>
          {t("deals.markLost")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setEditing(d)}>{t("common.edit")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const card = (d: Deal) => {
    const days = daysIn(d);
    const overdueNext = d.next_step_due && new Date(d.next_step_due) < new Date();
    return (
      <article
        key={d.id}
        tabIndex={0}
        onClick={() => setEditing(d)}
        onKeyDown={(e) => e.key === "Enter" && setEditing(d)}
        className="cursor-pointer space-y-1.5 rounded-lg border bg-card p-3 hover:border-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={d.title}
      >
        <div className="flex items-start gap-1.5">
          <b className="flex-1 text-sm leading-5">{d.title}</b>
          {moveMenu(d)}
        </div>
        {d.community && <p className="text-xs text-text-2">{d.community}</p>}
        <p className="num text-base font-semibold">{formatAED(d.value_aed)}</p>
        <p className="flex items-center gap-2 text-xs text-text-2">
          <span className="num">{d.commission_pct != null ? `${d.commission_pct}% · ${formatAED(commission(d), true)}` : "—"}</span>
          <span className={cn("num ms-auto", days > 30 ? "font-medium text-destructive" : days > 14 ? "font-medium text-warning" : "")} title={tn("deals.daysInStage", days)}>
            {days}d
          </span>
        </p>
        <p className={cn("flex items-center gap-1.5 border-t pt-1.5 text-xs", d.next_step ? (overdueNext ? "text-destructive" : "text-text-2") : "text-destructive")}>
          {d.next_step ? <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          <span className="flex-1 truncate">{d.next_step ?? t("deals.noNext")}</span>
          {d.owner_id && (
            <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[#E9E1CF] text-[11px] font-semibold text-[#5A430B]" title={nameOf(d.owner_id)} aria-label={nameOf(d.owner_id)}>
              {getInitials(nameOf(d.owner_id))}
            </span>
          )}
        </p>
      </article>
    );
  };

  return (
    <AppLayout pageTitle={t("deals.title")}>
      <div className="space-y-4">
        <PageHeader
          title={t("deals.title")}
          meta={
            <div className="flex rounded-lg bg-secondary p-0.5" role="group" aria-label={t("deals.board")}>
              {(["board", "table"] as const).map((v) => (
                <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm text-text-2 aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm">
                  {v === "board" ? <Columns3 className="h-4 w-4" aria-hidden="true" /> : <List className="h-4 w-4" aria-hidden="true" />}
                  {t(`deals.${v}`)}
                </button>
              ))}
            </div>
          }
          actions={
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("deals.new")}
            </Button>
          }
        />
        <div className="flex flex-wrap items-center gap-2">
          {privileged && (
            <div className="flex rounded-lg bg-secondary p-0.5" role="group" aria-label={t("deals.fOwner")}>
              {(["mine", "everyone"] as const).map((s) => (
                <button key={s} type="button" aria-pressed={scope === s} onClick={() => setScope(s)} className="h-8 rounded-md px-3 text-sm text-text-2 aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm">
                  {t(`deals.${s}`)}
                </button>
              ))}
            </div>
          )}
          <Select value={type} onValueChange={setType}>
            <SelectTrigger className="h-9 w-[150px]" aria-label={t("deals.fType")}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("deals.allTypes")}</SelectItem>
              {(["offplan", "resale", "rental"] as const).map((x) => <SelectItem key={x} value={x}>{t(`deals.type.${x}`)}</SelectItem>)}
            </SelectContent>
          </Select>
          <label className="flex items-center gap-2 text-sm text-text-2">
            <input type="checkbox" className="h-4 w-4 accent-primary" checked={showLost} onChange={(e) => setShowLost(e.target.checked)} />
            {t("deals.showLost")}
          </label>
        </div>

        {deals.isLoading ? (
          <LoadingRows rows={6} />
        ) : deals.error ? (
          <ErrorState error={deals.error} onRetry={() => void deals.refetch()} />
        ) : rows.length === 0 ? (
          <div className="rounded-xl border bg-card">
            <EmptyState icon={Handshake} title={t("deals.emptyTitle")} body={t("deals.emptyBody")} />
          </div>
        ) : (
          <>
            <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm text-text-2">
              {[
                [t("deals.pipeline"), formatAED(open.reduce((a, d) => a + (d.value_aed ?? 0), 0), true)],
                [t("deals.commission"), formatAED(open.reduce((a, d) => a + commission(d), 0), true)],
                [t("deals.closingMonth"), `${formatAED(closing.reduce((a, d) => a + (d.value_aed ?? 0), 0), true)} · ${closing.length}`],
                [t("deals.stalled"), String(stalled.length)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd className="num text-lg font-semibold text-foreground">{v}</dd>
                </div>
              ))}
            </dl>

            {view === "board" ? (
              <div className="grid snap-x snap-mandatory auto-cols-[minmax(250px,1fr)] grid-flow-col gap-3 overflow-x-auto pb-2" role="list" aria-label={t("deals.title")}>
                {stages.map((s) => {
                  const col = rows.filter((d) => d.stage === s);
                  return (
                    <section key={s} role="listitem" aria-label={`${t(`deals.stage.${s}`)}, ${col.length}`} className="flex min-h-[420px] snap-start flex-col gap-2 rounded-xl bg-secondary p-2.5">
                      <header className="px-1 pb-1">
                        <div className="flex items-center gap-2">
                          <span className={cn("inline-flex h-[22px] items-center gap-1.5 rounded-full px-2 text-2xs", tone[s])}>
                            <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                            {t(`deals.stage.${s}`)}
                          </span>
                          <span className="num ms-auto rounded bg-card px-1.5 text-xs">{col.length}</span>
                        </div>
                        <p className="num mt-1 text-xs text-text-2">
                          {formatAED(col.reduce((a, d) => a + (d.value_aed ?? 0), 0), true)} · {formatAED(col.reduce((a, d) => a + commission(d), 0), true)}
                        </p>
                      </header>
                      {col.map(card)}
                    </section>
                  );
                })}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border bg-card">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-secondary text-xs text-text-2 [&>th]:h-9 [&>th]:px-3 [&>th]:text-start [&>th]:font-medium">
                      <th>{t("deals.colDeal")}</th>
                      <th>{t("deals.colStage")}</th>
                      <th className="!text-end">{t("deals.colValue")}</th>
                      <th className="!text-end">{t("deals.colComm")}</th>
                      <th>{t("deals.colClose")}</th>
                      <th>{t("deals.colOwner")}</th>
                      <th><span className="sr-only">{t("deals.moveTo")}</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows
                      .filter((d) => showLost || d.stage !== "lost")
                      .sort((a, b) => DEAL_STAGES.indexOf(a.stage as DealStage) - DEAL_STAGES.indexOf(b.stage as DealStage))
                      .map((d) => (
                        <tr key={d.id} onClick={() => setEditing(d)} className="cursor-pointer border-b last:border-0 hover:bg-secondary [&>td]:h-row [&>td]:px-3">
                          <td className="font-medium">{d.title}</td>
                          <td>
                            <span className={cn("inline-flex h-[22px] items-center rounded-full px-2 text-2xs", tone[d.stage as DealStage])}>{t(`deals.stage.${d.stage}`)}</span>
                          </td>
                          <td className="num whitespace-nowrap text-end">{formatAED(d.value_aed)}</td>
                          <td className="num whitespace-nowrap text-end">{formatAED(commission(d))}</td>
                          <td className="whitespace-nowrap">{d.expected_close ? formatDate(d.expected_close, { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
                          <td className="whitespace-nowrap">{nameOf(d.owner_id) ?? "—"}</td>
                          <td className="text-end">{moveMenu(d)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
      <DealDialog open={creating} onOpenChange={setCreating} />
      <DealDialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)} deal={editing} />
    </AppLayout>
  );
}
