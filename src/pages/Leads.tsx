import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, BookmarkPlus, ChevronLeft, X, ChevronRight, FileSpreadsheet, Loader2, Mail, MessageCircle, Phone, Plus, Search, Trash2, UserPlus, Users } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AddLeadDialog } from "@/components/leads/AddLeadDialog";
import { ComposeEmailDialog } from "@/components/leads/ComposeEmailDialog";
import { WhatsAppComposeDialog } from "@/components/leads/WhatsAppComposeDialog";
import { ExcelImportDialog } from "@/components/email/ExcelImportDialog";
import { StatusPill } from "@/components/crm/StatusPill";
import { EmptyState, ErrorState, LoadingRows, PageHeader } from "@/components/crm/States";
import { useLeadMutations, useLeadsPage, useDuplicatePhones, type LeadSort, type LeadView } from "@/hooks/useLeadsPage";
import { useLeads } from "@/hooks/useLeads";
import { useTeamDirectory } from "@/hooks/useTeamDirectory";
import { useAuth } from "@/hooks/useAuth";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePrivileged, useSavedViewWrites, useSavedViews, type SavedLeadView } from "@/hooks/useCrmTables";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n";
import { LEAD_STATUSES } from "@/lib/status";
import { getInitials } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Lead } from "@/types/crm";

const PAGE_SIZE = 50;
const SOURCES = ["Meta", "Google", "TikTok", "Referral", "Website", "WhatsApp", "Property Finder", "Bayut", "Dubizzle", "Other"];
const PREFS_KEY = "crm.leads-view";

function readPrefs(): { view: LeadView; density: "compact" | "comfortable" } {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");
    return { view: p.view ?? "mine", density: p.density ?? "compact" };
  } catch {
    return { view: "mine", density: "compact" };
  }
}

export default function Leads() {
  const { t, tn, formatNumber, formatRelative } = useI18n();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { user, isAdmin, isManager } = useAuth();
  const { members, nameOf } = useTeamDirectory();
  const { createLead } = useLeads({ autoLoad: false });
  const { update, remove } = useLeadMutations();

  const prefs = useMemo(readPrefs, []);
  const [view, setView] = useState<LeadView>(prefs.view);
  const [density, setDensity] = useState(prefs.density);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState("all");
  const [source, setSource] = useState("all");
  const [sort, setSort] = useState<LeadSort>("next");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [addOpen, setAddOpen] = useState(() => searchParams.get("new") === "1");
  const [importOpen, setImportOpen] = useState(false);
  const [emailLead, setEmailLead] = useState<Lead | null>(null);
  const [waLead, setWaLead] = useState<Lead | null>(null);
  const privileged = usePrivileged();
  const saved = useSavedViews();
  const savedW = useSavedViewWrites();
  const [activeSaved, setActiveSaved] = useState<string | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saveShared, setSaveShared] = useState(false);
  const applySaved = (v: SavedLeadView) => {
    const f = (v.filters ?? {}) as { view?: LeadView; status?: string; source?: string; search?: string; sort?: LeadSort };
    setView(f.view ?? "all");
    setStatus(f.status ?? "all");
    setSource(f.source ?? "all");
    setSearch(f.search ?? "");
    setSort(f.sort ?? "next");
    setActiveSaved(v.id);
  };
  const saveCurrent = () => {
    if (!saveName.trim()) return;
    savedW.create
      .mutateAsync({ name: saveName.trim(), filters: { view, status, source, search, sort }, shared: privileged && saveShared })
      .then(() => {
        toast.success(t("views.saved"));
        setSaveOpen(false);
        setSaveName("");
      })
      .catch((e: Error) => toast.error(e.message));
  };

  useEffect(() => {
    if (searchParams.get("new") === "1") {
      setAddOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(search), 300);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    setPage(0);
    setSelected(new Set());
  }, [view, debounced, status, source, sort]);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ view, density }));
    } catch {
      /* ignore */
    }
  }, [view, density]);

  const query = useLeadsPage({ view, page, pageSize: PAGE_SIZE, search: debounced, status, source, sort });
  const rows = query.data?.rows ?? [];
  const total = query.data?.total ?? 0;
  const dupes = useDuplicatePhones(rows).data;
  const filtered = view !== "all" || !!debounced || status !== "all" || source !== "all";

  const views: { key: LeadView; label: string }[] = [
    { key: "mine", label: t("leads.viewMine") },
    { key: "unassigned", label: t("leads.viewUnassigned") },
    { key: "no-next", label: t("leads.viewNoNext") },
    { key: "hot", label: t("leads.viewHot") },
    { key: "all", label: t("leads.viewAll") },
  ];

  const ids = [...selected];
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const run = (p: Promise<unknown>, ok: string) =>
    p.then(() => toast.success(ok)).catch((e: Error) => toast.error(e.message));

  const assign = (targetIds: string[], memberId: string) =>
    run(update.mutateAsync({ ids: targetIds, patch: { assigned_to: memberId } }), t("leads.assigned", undefined, { name: nameOf(memberId) ?? "" })).then(() =>
      setSelected(new Set()),
    );
  const setLeadStatus = (targetIds: string[], s: string) =>
    run(update.mutateAsync({ ids: targetIds, patch: { status: s } }), t("leads.updated"));

  const nextCell = (l: Lead) => {
    if (!l.next_contact_date) return <span className="text-warning">{t("leads.noNext")}</span>;
    const overdue = new Date(l.next_contact_date) < new Date();
    return (
      <span className={cn(overdue && "font-medium text-destructive")}>
        {overdue ? t("leads.overdueBy", undefined, { when: formatRelative(l.next_contact_date) }) : formatRelative(l.next_contact_date)}
      </span>
    );
  };

  const quick = (l: Lead) => (
    <span className="flex gap-0.5">
      <Button asChild variant="ghost" size="icon-sm" aria-label={`${t("common.call")} ${l.full_name}`}>
        <a href={`tel:${l.phone}`} onClick={(e) => e.stopPropagation()}>
          <Phone className="h-4 w-4" />
        </a>
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`${t("common.whatsapp")} ${l.full_name}`}
        onClick={(e) => {
          e.stopPropagation();
          setWaLead(l);
        }}
      >
        <MessageCircle className="h-4 w-4 text-whatsapp" />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`${t("common.email")} ${l.full_name}`}
        onClick={(e) => {
          e.stopPropagation();
          if (l.email) setEmailLead(l);
          else toast.error(t("leads.noEmail"));
        }}
      >
        <Mail className="h-4 w-4" />
      </Button>
    </span>
  );

  const ownerPicker = (l: Lead) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className="-ms-1 inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 hover:bg-secondary"
          aria-label={`${t("leads.assignTo")} · ${l.full_name}`}
        >
          {l.assigned_to ? (
            <>
              <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[#E9E1CF] text-[11px] font-semibold text-[#5A430B]" aria-hidden="true">
                {getInitials(nameOf(l.assigned_to))}
              </span>
              <span className="max-w-[9rem] truncate">{l.assigned_to === user?.id ? t("common.you") : nameOf(l.assigned_to) ?? "—"}</span>
            </>
          ) : (
            <span className="text-muted-foreground">{t("common.unassigned")}</span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel>{t("leads.assignTo")}</DropdownMenuLabel>
        {members.map((m) => (
          <DropdownMenuItem key={m.id} onClick={() => assign([l.id], m.id)}>
            {m.full_name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const statusPicker = (l: Lead) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" onClick={(e) => e.stopPropagation()} className="rounded-full" aria-label={`${t("leads.statusTo")} · ${l.full_name}`}>
          <StatusPill status={l.status} doNotContact={l.do_not_contact} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel>{t("leads.statusTo")}</DropdownMenuLabel>
        {LEAD_STATUSES.map((s) => (
          <DropdownMenuItem key={s} onClick={() => setLeadStatus([l.id], s)}>
            <StatusPill status={s} />
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const budget = (l: Lead) => (l.budget_max ?? l.budget_min ? formatNumber(l.budget_max ?? l.budget_min ?? 0) : "—");

  return (
    <AppLayout pageTitle={t("leads.title")}>
      <div className="space-y-4">
        <PageHeader
          title={t("leads.title")}
          meta={query.data ? tn("leads.total", total) : undefined}
          actions={
            <>
              <Button variant="secondary" onClick={() => setImportOpen(true)} className="hidden sm:inline-flex">
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                {t("leads.import")}
              </Button>
              <Button variant="primary" onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t("leads.add")}
              </Button>
            </>
          }
        />

        <nav aria-label={t("leads.views")} className="-mx-4 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
          <div className="flex gap-1">
            {views.map((v) => (
              <button
                key={v.key}
                type="button"
                aria-current={view === v.key && !activeSaved ? "page" : undefined}
                onClick={() => {
                  setView(v.key);
                  setActiveSaved(null);
                }}
                className="-mb-px whitespace-nowrap border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-text-2 aria-[current=page]:border-primary aria-[current=page]:text-foreground"
              >
                {v.label}
              </button>
            ))}
            {(saved.data ?? []).map((v) => (
              <span key={v.id} className="-mb-px inline-flex items-center border-b-2 border-transparent has-[[aria-current=page]]:border-primary">
                <button
                  type="button"
                  aria-current={activeSaved === v.id ? "page" : undefined}
                  onClick={() => applySaved(v)}
                  className="whitespace-nowrap py-2.5 ps-3 pe-1 text-sm font-medium text-text-2 aria-[current=page]:text-foreground"
                >
                  {v.name}
                </button>
                {v.user_id === user?.id && (
                  <button
                    type="button"
                    className="rounded p-1 text-muted-foreground hover:bg-secondary"
                    aria-label={`${t("views.delete")}: ${v.name}`}
                    onClick={() =>
                      savedW.remove
                        .mutateAsync(v.id)
                        .then(() => {
                          if (activeSaved === v.id) setActiveSaved(null);
                          toast.success(t("views.deleted"));
                        })
                        .catch((e: Error) => toast.error(e.message))
                    }
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </span>
            ))}
            <button
              type="button"
              onClick={() => setSaveOpen(true)}
              className="-mb-px inline-flex items-center gap-1 whitespace-nowrap border-b-2 border-transparent px-3 py-2.5 text-sm text-muted-foreground hover:text-foreground"
            >
              <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
              {t("views.save")}
            </button>
          </div>
        </nav>
        <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>{t("views.save")}</DialogTitle>
            </DialogHeader>
            <form
              id="save-view"
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                saveCurrent();
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="view-name">{t("views.name")}</Label>
                <Input id="view-name" required maxLength={60} value={saveName} onChange={(e) => setSaveName(e.target.value)} />
              </div>
              {privileged && (
                <div className="flex items-center gap-3">
                  <Switch id="view-shared" checked={saveShared} onCheckedChange={setSaveShared} />
                  <Label htmlFor="view-shared">{t("views.share")}</Label>
                </div>
              )}
            </form>
            <DialogFooter>
              <Button variant="secondary" onClick={() => setSaveOpen(false)}>{t("common.cancel")}</Button>
              <Button type="submit" form="save-view" disabled={savedW.create.isPending}>{t("common.save")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <span className="sr-only">{t("leads.search")}</span>
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("leads.search")}
              className="h-9 w-full rounded-lg border border-input bg-card ps-9 pe-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
            />
          </label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="h-9 w-[150px]" aria-label={t("leads.colStatus")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("leads.allStatuses")}</SelectItem>
              {LEAD_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {t(`status.${s.toLowerCase()}`, s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={source} onValueChange={setSource}>
            <SelectTrigger className="h-9 w-[140px]" aria-label={t("leads.colSource")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("leads.allSources")}</SelectItem>
              {SOURCES.map((s) => (
                <SelectItem key={s} value={s}>
                  {t(`source.${s}`, s)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={(v) => setSort(v as LeadSort)}>
            <SelectTrigger className="h-9 w-[170px]" aria-label={t("leads.sort")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="next">{t("leads.sortNext")}</SelectItem>
              <SelectItem value="newest">{t("leads.sortNewest")}</SelectItem>
              <SelectItem value="activity">{t("leads.sortActivity")}</SelectItem>
            </SelectContent>
          </Select>
          {!isMobile && (
            <div className="ms-auto flex rounded-lg bg-secondary p-0.5" role="group" aria-label={t("leads.density")}>
              {(["compact", "comfortable"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={density === d}
                  onClick={() => setDensity(d)}
                  className="h-8 rounded-md px-3 text-sm text-text-2 aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm"
                >
                  {t(`leads.${d}`)}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border bg-card">
          {selected.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 bg-primary px-3 py-2 text-primary-foreground" role="region" aria-label={tn("leads.selected", selected.size)}>
              <b className="num me-2 text-sm">{tn("leads.selected", selected.size)}</b>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="secondary">
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    {t("leads.assign")}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  {members.map((m) => (
                    <DropdownMenuItem key={m.id} onClick={() => assign(ids, m.id)}>
                      {m.full_name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="secondary">{t("leads.changeStatus")}</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  {LEAD_STATUSES.map((s) => (
                    <DropdownMenuItem key={s} onClick={() => setLeadStatus(ids, s).then(() => setSelected(new Set()))}>
                      <StatusPill status={s} />
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              {isAdmin && (
                <Button size="sm" variant="secondary" onClick={() => setConfirmDelete(true)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  {t("leads.delete")}
                </Button>
              )}
              <Button size="sm" variant="ghost" className="ms-auto text-primary-foreground hover:bg-white/10" onClick={() => setSelected(new Set())}>
                {t("leads.clear")}
              </Button>
            </div>
          )}

          {query.isLoading ? (
            <LoadingRows rows={8} />
          ) : query.error ? (
            <div className="p-4">
              <ErrorState error={query.error} onRetry={() => void query.refetch()} />
            </div>
          ) : rows.length === 0 ? (
            filtered ? (
              <EmptyState
                icon={Search}
                title={t("leads.emptyFilterTitle")}
                body={t("leads.emptyFilterBody")}
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setView("all");
                      setSearch("");
                      setStatus("all");
                      setSource("all");
                    }}
                  >
                    {t("common.clearFilters")}
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={Users}
                title={t("leads.emptyFirstTitle")}
                body={t("leads.emptyFirstBody")}
                action={
                  <>
                    <Button variant="primary" onClick={() => setAddOpen(true)}>{t("leads.add")}</Button>
                    {(isAdmin || isManager) && (
                      <Button variant="secondary" asChild>
                        <Link to="/settings/integrations">{t("nav.settings")}</Link>
                      </Button>
                    )}
                  </>
                }
              />
            )
          ) : isMobile ? (
            <ul className="divide-y">
              {rows.map((l) => (
                <li key={l.id}>
                  <Link to={`/leads/${l.id}`} className="block px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-base font-semibold">{l.full_name}</span>
                      <StatusPill status={l.status} doNotContact={l.do_not_contact} />
                    </div>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      <bdi dir="ltr" className="num">{l.phone}</bdi>
                      {l.preferred_area ? ` · ${l.preferred_area}` : ""}
                    </p>
                    <p className="mt-1 text-sm">{nextCell(l)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-0 text-sm" aria-label={t("leads.title")}>
                <thead>
                  <tr className="[&>th]:sticky [&>th]:top-0 [&>th]:h-9 [&>th]:whitespace-nowrap [&>th]:border-b [&>th]:bg-secondary [&>th]:px-3 [&>th]:text-start [&>th]:text-xs [&>th]:font-medium [&>th]:text-text-2">
                    <th className="w-9">
                      <Checkbox
                        checked={allOnPage}
                        onCheckedChange={() => setSelected(allOnPage ? new Set() : new Set(rows.map((r) => r.id)))}
                        aria-label={t("leads.selectAll")}
                      />
                    </th>
                    <th>{t("leads.colName")}</th>
                    <th>{t("leads.colStatus")}</th>
                    <th>{t("leads.colOwner")}</th>
                    <th>{t("leads.colNext")}</th>
                    <th>{t("leads.colLast")}</th>
                    <th>{t("leads.colSource")}</th>
                    <th className="!text-end">{t("leads.colBudget")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((l) => (
                    <tr
                      key={l.id}
                      aria-selected={selected.has(l.id)}
                      onClick={() => navigate(`/leads/${l.id}`)}
                      className={cn(
                        "group cursor-pointer hover:bg-secondary aria-selected:bg-row-selected [&>td]:border-b [&>td]:px-3",
                        density === "compact" ? "[&>td]:h-row" : "[&>td]:h-row-comfy",
                      )}
                    >
                      <td onClick={(e) => e.stopPropagation()}>
                        <Checkbox checked={selected.has(l.id)} onCheckedChange={() => toggle(l.id)} aria-label={t("leads.select", undefined, { name: l.full_name })} />
                      </td>
                      <td>
                        <div className="flex min-w-[220px] items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold" aria-hidden="true">
                            {getInitials(l.full_name)}
                          </span>
                          <div className="min-w-0 flex-1 leading-tight">
                            <Link to={`/leads/${l.id}`} onClick={(e) => e.stopPropagation()} className="block truncate font-semibold hover:underline">
                              {l.full_name}
                            </Link>
                            <span className="block truncate text-xs text-muted-foreground">
                              <bdi dir="ltr" className="num">{l.phone}</bdi>
                              {dupes?.has(l.phone) && (
                                <span className="ms-1.5 inline-flex items-center gap-1 rounded bg-warning-bg px-1 font-medium text-warning">
                                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                  {t("leads.duplicate")}
                                </span>
                              )}
                            </span>
                          </div>
                          <span className="invisible group-focus-within:visible group-hover:visible">{quick(l)}</span>
                        </div>
                      </td>
                      <td>{statusPicker(l)}</td>
                      <td className="whitespace-nowrap">{ownerPicker(l)}</td>
                      <td className="min-w-[150px]">{nextCell(l)}</td>
                      <td className="whitespace-nowrap text-text-2">{l.last_activity_at ? formatRelative(l.last_activity_at) : t("common.never")}</td>
                      <td className="whitespace-nowrap">{t(`source.${l.source}`, l.source)}</td>
                      <td className="whitespace-nowrap text-end leading-tight">
                        <span className="num">{budget(l)}</span>
                        {l.preferred_area && <span className="block text-xs text-muted-foreground">{l.preferred_area}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {total > 0 && (
            <div className="flex items-center gap-3 border-t px-3 py-2 text-sm text-text-2">
              <span className="num">
                {t("leads.range", undefined, {
                  from: formatNumber(page * PAGE_SIZE + 1),
                  to: formatNumber(Math.min(total, (page + 1) * PAGE_SIZE)),
                  total: formatNumber(total),
                })}
              </span>
              {query.isFetching && <Loader2 className="h-4 w-4 animate-spin" aria-label={t("common.loading")} />}
              <div className="ms-auto flex gap-1.5">
                <Button variant="secondary" size="icon-sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)} aria-label={t("common.previous")}>
                  <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" />
                </Button>
                <Button
                  variant="secondary"
                  size="icon-sm"
                  disabled={(page + 1) * PAGE_SIZE >= total}
                  onClick={() => setPage((p) => p + 1)}
                  aria-label={t("common.next")}
                >
                  <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      <AddLeadDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onLeadAdded={async (data) => {
          const created = await createLead(data);
          if (created) {
            setAddOpen(false);
            navigate(`/leads/${created.id}`);
          }
        }}
      />
      <ExcelImportDialog open={importOpen} onOpenChange={setImportOpen} mode="leads" onImportComplete={() => void query.refetch()} />
      {emailLead && <ComposeEmailDialog open onOpenChange={(o) => !o && setEmailLead(null)} lead={emailLead} />}
      <WhatsAppComposeDialog open={!!waLead} onOpenChange={(o) => !o && setWaLead(null)} lead={waLead} />
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tn("leads.deleteTitle", selected.size)}</AlertDialogTitle>
            <AlertDialogDescription>{t("leads.deleteBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => run(remove.mutateAsync(ids), t("leads.deleted")).then(() => setSelected(new Set()))}
            >
              {t("leads.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
