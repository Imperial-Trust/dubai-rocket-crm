import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, Building2, CalendarDays, Check, ChevronRight, Globe, Inbox as InboxIcon, Mail, MessageCircle, Phone, PhoneMissed } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { StatusPill } from "@/components/crm/StatusPill";
import { SlaTimer, useNow } from "@/components/crm/SlaTimer";
import { EmptyState, ErrorState, LoadingRows } from "@/components/crm/States";
import { LeadConversationPanel } from "@/components/conversation/LeadConversationPanel";
import { useInbox, useInboxTabCounts, type InboxItem, type InboxKind, type InboxScope, type InboxTab } from "@/hooks/useInbox";
import { useLeadMutations } from "@/hooks/useLeadsPage";
import { useAuth } from "@/hooks/useAuth";
import { useIsMobile } from "@/hooks/use-mobile";
import { useTeamDirectory } from "@/hooks/useTeamDirectory";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/i18n";
import { getInitials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PORTAL_SOURCE } from "@/types/crm";

const kindIcon: Record<InboxKind, typeof Phone> = {
  lead: Globe,
  whatsapp: MessageCircle,
  email: Mail,
  portal: Building2,
  missed: PhoneMissed,
  callback: Phone,
  task: CalendarDays,
};

const TABS: InboxTab[] = ["new", "replies", "calls", "today"];
const PORTAL_SOURCES = new Set<string>(Object.values(PORTAL_SOURCE));

export default function Inbox() {
  const { t, formatDate, formatNumber } = useI18n();
  const { user, isAdmin, isManager } = useAuth();
  const { nameOf } = useTeamDirectory();
  const isMobile = useIsMobile();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = (TABS.includes(params.get("tab") as InboxTab) ? params.get("tab") : "new") as InboxTab;
  const [scope, setScope] = useState<InboxScope>(isAdmin || isManager ? "team" : "mine");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const query = useInbox(tab, scope);
  const counts = useInboxTabCounts(scope).data;
  const { claim } = useLeadMutations();
  const now = useNow(1000);
  const items = useMemo(() => query.data ?? [], [query.data]);
  const selected = items.find((i) => i.key === selectedKey) ?? null;

  // On desktop, open the first item so the reply box is one click away.
  useEffect(() => {
    if (!isMobile && !selected && items.length) setSelectedKey(items[0].key);
  }, [items, selected, isMobile]);

  const setTab = (next: InboxTab) => {
    setSelectedKey(null);
    setParams(next === "new" ? {} : { tab: next }, { replace: true });
  };

  // j/k move through the list, like most mail clients.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, [contenteditable=true], [role=dialog]")) return;
      if (e.key !== "j" && e.key !== "k") return;
      const idx = items.findIndex((i) => i.key === selectedKey);
      const next = items[Math.min(items.length - 1, Math.max(0, idx + (e.key === "j" ? 1 : -1)))];
      if (next) setSelectedKey(next.key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, selectedKey]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["inbox"] });
    void qc.invalidateQueries({ queryKey: ["inbox-count"] });
  };

  const markDone = async (item: InboxItem) => {
    let error: unknown = null;
    if (item.kind === "callback") ({ error } = await supabase.from("callbacks").update({ completed: true }).eq("id", item.refId));
    if (item.kind === "task" || item.kind === "portal") ({ error } = await supabase.from("activities").update({ completed: true }).eq("id", item.refId));
    if (item.kind === "email") ({ error } = await supabase.from("emails").update({ read_at: new Date().toISOString() }).eq("id", item.refId));
    if (item.kind === "missed") ({ error } = await supabase.from("inbound_calls").update({ handled: true }).eq("id", item.refId));
    if (error) return toast.error((error as Error).message);
    setSelectedKey(null);
    refresh();
  };

  const doClaim = (leadId: string) =>
    claim
      .mutateAsync(leadId)
      .then(() => toast.success(t("inbox.claimed")))
      .catch((e: Error) => toast.error(e.message));

  const label = (k: InboxKind) =>
    k === "whatsapp" ? t("inbox.waReply") : k === "email" ? t("inbox.emailReply") : k === "missed" ? t("inbox.missedCall") : k === "callback" ? t("inbox.callback") : k === "task" ? t("inbox.task") : k === "portal" ? t("inbox.portalEnquiry") : "";

  const groups = useMemo(() => {
    if (tab === "new" && scope !== "unassigned") {
      const unassigned = items.filter((i) => !i.lead?.assigned_to);
      const mine = items.filter((i) => i.lead?.assigned_to === user?.id);
      const team = items.filter((i) => i.lead?.assigned_to && i.lead.assigned_to !== user?.id);
      return [
        { title: t("inbox.groupClaim"), items: unassigned, alert: true },
        { title: t("inbox.groupMine"), items: mine },
        { title: t("inbox.groupTeam"), items: team },
      ].filter((g) => g.items.length);
    }
    if (tab === "today" || tab === "calls") {
      const overdue = items.filter((i) => new Date(i.at).getTime() < now && i.kind !== "missed");
      const rest = items.filter((i) => !overdue.includes(i));
      return [
        { title: t("inbox.overdueGroup"), items: overdue, alert: true },
        { title: t("inbox.laterToday"), items: rest },
      ].filter((g) => g.items.length);
    }
    return [{ title: "", items }];
  }, [items, tab, scope, user?.id, t, now]);

  const empty = {
    new: [t("inbox.emptyNewTitle"), t("inbox.emptyNewBody")],
    replies: [t("inbox.emptyRepliesTitle"), t("inbox.emptyRepliesBody")],
    calls: [t("inbox.emptyCallsTitle"), t("inbox.emptyCallsBody")],
    today: [t("inbox.emptyTodayTitle"), t("inbox.emptyTodayBody")],
  }[tab];

  const time = (iso: string) => formatDate(iso, { hour: "2-digit", minute: "2-digit", hour12: false });
  const showList = !isMobile || !selected;
  const showDetail = !isMobile || !!selected;

  const list = (
    <section aria-label={t("inbox.title")} className="flex min-h-0 flex-col border-e bg-card">
      <div className="flex flex-wrap items-center gap-2 px-4 pt-4">
        <h1 className="text-xl font-semibold">{t("inbox.title")}</h1>
        <div className="ms-auto flex rounded-lg bg-secondary p-0.5" role="group" aria-label={t("inbox.whose")}>
          {(["mine", "unassigned", ...(isAdmin || isManager ? ["team"] : [])] as InboxScope[]).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={scope === s}
              onClick={() => {
                setScope(s);
                setSelectedKey(null);
              }}
              className="h-8 rounded-md px-3 text-sm font-medium text-text-2 aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
            >
              {t(`inbox.${s}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 flex gap-1 overflow-x-auto border-b px-3" role="tablist" aria-label={t("inbox.title")}>
        {TABS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className="-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-2.5 py-2.5 text-sm font-medium text-text-2 aria-selected:border-primary aria-selected:text-foreground"
          >
            {t(`inbox.tab${k[0].toUpperCase()}${k.slice(1)}`)}
            {counts && counts[k] > 0 && <span className="num rounded-full bg-secondary px-1.5 text-xs">{formatNumber(counts[k])}</span>}
          </button>
        ))}
      </div>
      {(tab === "replies" || tab === "today") && (
        <div className="flex justify-end border-b px-4 py-1.5">
          <Link to={tab === "replies" ? "/mailbox" : "/calendar"} className="text-sm text-link hover:underline">
            {tab === "replies" ? t("inbox.mailbox") : t("inbox.calendar")}
          </Link>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto pb-24 md:pb-0">
        {query.isLoading ? (
          <LoadingRows rows={6} />
        ) : query.error ? (
          <div className="p-4">
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          </div>
        ) : items.length === 0 ? (
          <EmptyState icon={tab === "new" ? Check : InboxIcon} title={empty[0]} body={empty[1]} />
        ) : (
          groups.map((g) => (
            <div key={g.title || "all"}>
              {g.title && (
                <h2 className="flex items-center gap-2 border-b bg-background px-4 pb-1.5 pt-3 text-xs font-semibold text-text-2">
                  {g.alert && <AlertTriangle className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />}
                  {g.title}
                </h2>
              )}
              <ul>
                {g.items.map((item) => {
                  const Icon = item.kind === "lead" && PORTAL_SOURCES.has(item.lead?.source ?? "") ? Building2 : kindIcon[item.kind];
                  const active = item.key === selectedKey;
                  return (
                    <li key={item.key}>
                      <div
                        role="button"
                        tabIndex={0}
                        aria-current={active ? "true" : undefined}
                        onClick={() => setSelectedKey(item.key)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedKey(item.key);
                          }
                        }}
                        className={cn(
                          "grid cursor-pointer grid-cols-[28px_minmax(0,1fr)_auto] gap-2.5 border-b px-4 py-3 hover:bg-secondary",
                          active && "bg-row-selected shadow-[inset_3px_0_0_hsl(var(--primary))] rtl:shadow-[inset_-3px_0_0_hsl(var(--primary))]",
                        )}
                      >
                        <span className={cn("flex h-7 w-7 items-center justify-center rounded-lg bg-secondary", item.kind === "whatsapp" && "text-whatsapp", item.kind === "missed" && "text-destructive")} aria-hidden="true">
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-semibold">{item.title}</span>
                            {item.lead && tab !== "new" && <StatusPill status={item.lead.status} doNotContact={!!item.lead.do_not_contact} />}
                          </div>
                          {item.snippet && <p dir="auto" className="truncate text-sm text-text-2">{item.snippet}</p>}
                          <p className="truncate text-xs text-muted-foreground">
                            {item.kind === "lead" ? t(`source.${item.lead?.source}`, item.lead?.source ?? "") : label(item.kind)}
                            {item.lead?.assigned_to && tab === "new" && item.lead.assigned_to !== user?.id ? ` · ${nameOf(item.lead.assigned_to) ?? ""}` : ""}
                            {item.phone && !item.lead ? <> · <bdi dir="ltr" className="num">{item.phone}</bdi></> : null}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1.5">
                          {item.sla ? <SlaTimer since={item.sla.since} targetSec={item.sla.targetSec} now={now} /> : <span className="num text-xs text-muted-foreground">{time(item.at)}</span>}
                          {item.kind === "lead" && !item.lead?.assigned_to && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={(e) => {
                                e.stopPropagation();
                                void doClaim(item.refId);
                              }}
                            >
                              {t("inbox.claim")}
                            </Button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>
    </section>
  );

  const detail = (
    <section aria-label={selected?.title ?? t("inbox.selectTitle")} className="flex min-h-0 flex-col bg-background">
      {!selected ? (
        <EmptyState icon={InboxIcon} title={t("inbox.selectTitle")} body={t("inbox.selectBody")} className="my-auto" />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 border-b bg-card px-4 py-3 sm:px-5">
            {isMobile && (
              <Button variant="ghost" size="icon" onClick={() => setSelectedKey(null)} aria-label={t("common.back")}>
                <ArrowLeft className="h-5 w-5 rtl:-scale-x-100" />
              </Button>
            )}
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DDEBE3] font-semibold text-[#14532D]" aria-hidden="true">
              {getInitials(selected.lead?.full_name ?? selected.title)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold">{selected.lead?.full_name ?? selected.title}</p>
              <p className="truncate text-xs text-text-2">
                <bdi dir="ltr" className="num">{selected.lead?.phone ?? selected.phone}</bdi>
                {selected.lead && (
                  <>
                    {" · "}
                    {selected.lead.assigned_to ? (selected.lead.assigned_to === user?.id ? t("common.you") : nameOf(selected.lead.assigned_to)) : t("common.unassigned")}
                  </>
                )}
              </p>
            </div>
            {selected.lead && <StatusPill status={selected.lead.status} doNotContact={!!selected.lead.do_not_contact} />}
            {(selected.phone || selected.lead?.phone) && (
              <Button variant="secondary" size="sm" asChild>
                <a href={`tel:${selected.lead?.phone ?? selected.phone}`}>
                  <Phone className="h-4 w-4" aria-hidden="true" />
                  {selected.kind === "missed" ? t("inbox.callBack") : t("common.call")}
                </a>
              </Button>
            )}
            {selected.kind === "lead" && !selected.lead?.assigned_to && (
              <Button size="sm" onClick={() => void doClaim(selected.refId)}>
                {t("inbox.claim")}
              </Button>
            )}
            {selected.kind !== "lead" && selected.kind !== "whatsapp" && (
              <Button variant="secondary" size="sm" onClick={() => void markDone(selected)}>
                <Check className="h-4 w-4" aria-hidden="true" />
                {t("inbox.markDone")}
              </Button>
            )}
            {selected.lead && (
              <Button variant="ghost" size="sm" asChild>
                <Link to={`/leads/${selected.lead.id}`}>
                  {t("inbox.openProfile")}
                  <ChevronRight className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
                </Link>
              </Button>
            )}
          </div>
          {selected.lead ? (
            <LeadConversationPanel key={selected.lead.id} lead={selected.lead} className="min-h-0 flex-1 pb-[72px] md:pb-0" />
          ) : (
            <EmptyState icon={PhoneMissed} title={selected.title || t("inbox.unknownCaller")} body={t("inbox.fromNumber", undefined, { n: selected.phone ?? "" })} className="my-auto" />
          )}
        </>
      )}
    </section>
  );

  return (
    <AppLayout pageTitle={t("inbox.title")} bleed>
      <div className={cn("grid h-full min-h-0", isMobile ? "h-[calc(100dvh-56px-72px)]" : "grid-cols-[minmax(340px,440px)_minmax(0,1fr)]")}>
        {showList && list}
        {showDetail && detail}
      </div>
    </AppLayout>
  );
}
