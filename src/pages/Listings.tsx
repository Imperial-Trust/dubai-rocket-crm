import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, Building2, FileText, Layers, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { EmptyState, ErrorState, LoadingRows, PageHeader } from "@/components/crm/States";
import { ConfirmDelete } from "@/components/crm/ConfirmDelete";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import {
  useBrochureWrites,
  useBrochures,
  usePrivileged,
  useProjectWrites,
  useProjects,
  usePropertyWrites,
  useProperties,
  type Project,
  type Property,
} from "@/hooks/useCrmTables";
import { useAuth } from "@/hooks/useAuth";
import { useTeamDirectory } from "@/hooks/useTeamDirectory";
import { useI18n } from "@/i18n";
import { planTotal, schedule, type PaymentPlan } from "@/lib/paymentPlan";
import { cn } from "@/lib/utils";

type Tab = "units" | "projects" | "media";
const TYPES = ["apartment", "villa", "townhouse", "penthouse", "plot", "office", "retail", "other"] as const;
const STATUSES = ["available", "under_offer", "sold", "rented", "withdrawn"] as const;
const LANGS = ["en", "ar", "ru", "zh", "other"] as const;
const BUCKET = "listing-media";

const num = (v: string) => (v.trim() === "" ? null : Number(v));
const str = (v: string) => v.trim() || null;

function permitState(p: Property) {
  if (!p.permit_expires) return null;
  const days = (new Date(p.permit_expires).getTime() - Date.now()) / 86400000;
  return days < 0 ? "expired" : days < 30 ? "soon" : null;
}

export default function Listings() {
  const { t, formatNumber, formatAED, formatDate } = useI18n();
  const { user } = useAuth();
  const privileged = usePrivileged();
  const { members, nameOf } = useTeamDirectory();
  const [params, setParams] = useSearchParams();
  const tab = (["units", "projects", "media"].includes(params.get("tab") ?? "") ? params.get("tab") : "units") as Tab;

  const properties = useProperties();
  const projects = useProjects();
  const brochures = useBrochures();
  const propW = usePropertyWrites();
  const projW = useProjectWrites();
  const broW = useBrochureWrites();

  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [unit, setUnit] = useState<Record<string, string> | null>(null);
  const [project, setProject] = useState<Record<string, string> | null>(null);
  const [calc, setCalc] = useState<Project | null>(null);
  const [calcPrice, setCalcPrice] = useState("");
  const [upload, setUpload] = useState<{ title: string; language: string; project_id: string; file: File | null } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [del, setDel] = useState<{ kind: "unit" | "project" | "brochure"; id: string; path?: string } | null>(null);

  const units = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (properties.data ?? []).filter(
      (p) =>
        (status === "all" || p.status === status) &&
        (!needle || [p.reference, p.community, p.building, p.unit_number].some((x) => x?.toLowerCase().includes(needle))),
    );
  }, [properties.data, q, status]);

  const canEditUnit = (p: Property) => privileged || p.listing_agent_id === user?.id;
  const projectName = (id: string | null) => (projects.data ?? []).find((p) => p.id === id)?.name;

  const openUnit = (p?: Property) =>
    setUnit({
      id: p?.id ?? "",
      reference: p?.reference ?? "",
      listing_type: p?.listing_type ?? "sale",
      community: p?.community ?? "",
      building: p?.building ?? "",
      unit_number: p?.unit_number ?? "",
      property_type: p?.property_type ?? "apartment",
      bedrooms: p?.bedrooms != null ? String(p.bedrooms) : "",
      size_sqft: p?.size_sqft != null ? String(p.size_sqft) : "",
      price_aed: p?.price_aed != null ? String(p.price_aed) : "",
      status: p?.status ?? "available",
      trakheesi_permit: p?.trakheesi_permit ?? "",
      permit_expires: p?.permit_expires ?? "",
      listing_agent_id: p?.listing_agent_id ?? user?.id ?? "",
      project_id: p?.project_id ?? "",
      description: p?.description ?? "",
    });

  const saveUnit = async () => {
    if (!unit) return;
    const row = {
      reference: str(unit.reference),
      listing_type: unit.listing_type,
      community: str(unit.community),
      building: str(unit.building),
      unit_number: str(unit.unit_number),
      property_type: unit.property_type,
      bedrooms: num(unit.bedrooms),
      size_sqft: num(unit.size_sqft),
      price_aed: num(unit.price_aed),
      status: unit.status,
      trakheesi_permit: str(unit.trakheesi_permit),
      permit_expires: unit.permit_expires || null,
      listing_agent_id: unit.listing_agent_id || null,
      project_id: unit.project_id || null,
      description: str(unit.description),
    };
    try {
      if (unit.id) await propW.update.mutateAsync({ id: unit.id, patch: row });
      else await propW.create.mutateAsync(row);
      toast.success(t("listings.saved"));
      setUnit(null);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const openProject = (p?: Project) => {
    const plan = (p?.payment_plan ?? {}) as Partial<PaymentPlan>;
    setProject({
      id: p?.id ?? "",
      name: p?.name ?? "",
      developer: p?.developer ?? "",
      community: p?.community ?? "",
      handover_quarter: p?.handover_quarter ?? "",
      starting_price_aed: p?.starting_price_aed != null ? String(p.starting_price_aed) : "",
      units_available: p?.units_available != null ? String(p.units_available) : "",
      booking: String(plan.booking ?? 10),
      construction: String(plan.construction ?? 50),
      handover: String(plan.handover ?? 40),
      post_handover: String(plan.post_handover ?? 0),
    });
  };

  const projectPlan = (p: Record<string, string>): PaymentPlan => ({
    booking: Number(p.booking) || 0,
    construction: Number(p.construction) || 0,
    handover: Number(p.handover) || 0,
    post_handover: Number(p.post_handover) || 0,
  });

  const saveProject = async () => {
    if (!project) return;
    const plan = projectPlan(project);
    if (planTotal(plan) !== 100) return toast.error(t("listings.planMustTotal"));
    const row = {
      name: project.name.trim(),
      developer: str(project.developer),
      community: str(project.community),
      handover_quarter: str(project.handover_quarter),
      starting_price_aed: num(project.starting_price_aed),
      units_available: num(project.units_available),
      payment_plan: plan as unknown as Record<string, number>,
    };
    try {
      if (project.id) await projW.update.mutateAsync({ id: project.id, patch: row });
      else await projW.create.mutateAsync(row);
      toast.success(t("listings.saved"));
      setProject(null);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const doUpload = async () => {
    if (!upload?.file || !upload.title.trim()) return;
    setUploading(true);
    try {
      const path = `brochures/${crypto.randomUUID()}.pdf`;
      const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, upload.file, { contentType: "application/pdf" });
      if (upErr) throw upErr;
      await broW.create.mutateAsync({ title: upload.title.trim(), language: upload.language, project_id: upload.project_id || null, storage_path: path });
      toast.success(t("listings.saved"));
      setUpload(null);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const openFile = async (path: string) => {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 600);
    if (error || !data) return toast.error(error?.message ?? "");
    window.open(data.signedUrl, "_blank", "noopener");
  };

  const confirmDelete = async () => {
    if (!del) return;
    try {
      if (del.kind === "unit") await propW.remove.mutateAsync(del.id);
      if (del.kind === "project") await projW.remove.mutateAsync(del.id);
      if (del.kind === "brochure") {
        await broW.remove.mutateAsync(del.id);
        if (del.path) await supabase.storage.from(BUCKET).remove([del.path]);
      }
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const tabs: { key: Tab; icon: typeof Building2 }[] = [
    { key: "units", icon: Building2 },
    { key: "projects", icon: Layers },
    { key: "media", icon: FileText },
  ];
  const primary =
    tab === "units" ? (
      <Button variant="primary" onClick={() => openUnit()} disabled={!privileged}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t("listings.addUnit")}
      </Button>
    ) : tab === "projects" ? (
      <Button variant="primary" onClick={() => openProject()} disabled={!privileged}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        {t("listings.addProject")}
      </Button>
    ) : (
      <Button variant="primary" onClick={() => setUpload({ title: "", language: "en", project_id: "", file: null })} disabled={!privileged}>
        <Upload className="h-4 w-4" aria-hidden="true" />
        {t("listings.upload")}
      </Button>
    );

  const field = (state: Record<string, string>, set: (s: Record<string, string>) => void, key: string, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`f-${key}`}>{label}</Label>
      <Input id={`f-${key}`} value={state[key]} onChange={(e) => set({ ...state, [key]: e.target.value })} {...props} />
    </div>
  );
  const select = (state: Record<string, string>, set: (s: Record<string, string>) => void, key: string, label: string, options: { value: string; label: string }[]) => (
    <div className="space-y-1.5">
      <Label htmlFor={`f-${key}`}>{label}</Label>
      <Select value={state[key] || "__none"} onValueChange={(v) => set({ ...state, [key]: v === "__none" ? "" : v })}>
        <SelectTrigger id={`f-${key}`}><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value || "__none"} value={o.value || "__none"}>{o.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  const active = tab === "units" ? properties : tab === "projects" ? projects : brochures;
  return (
    <AppLayout pageTitle={t("listings.title")}>
      <div className="space-y-4">
        <PageHeader title={t("listings.title")} actions={primary} />
        {!privileged && <p className="text-sm text-muted-foreground">{t("listings.readOnly")}</p>}
        <nav aria-label={t("listings.title")} className="flex gap-1 border-b">
          {tabs.map(({ key, icon: Icon }) => (
            <button
              key={key}
              type="button"
              aria-current={tab === key ? "page" : undefined}
              onClick={() => setParams(key === "units" ? {} : { tab: key }, { replace: true })}
              className="-mb-px inline-flex items-center gap-1.5 border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-text-2 aria-[current=page]:border-primary aria-[current=page]:text-foreground"
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {t(`listings.${key}`)}
            </button>
          ))}
        </nav>

        {active.isLoading ? (
          <LoadingRows rows={6} />
        ) : active.error ? (
          <ErrorState error={active.error} onRetry={() => void active.refetch()} />
        ) : tab === "units" ? (
          <>
            <div className="flex flex-wrap gap-2">
              <label className="relative min-w-[220px] flex-1 sm:max-w-sm">
                <span className="sr-only">{t("listings.searchUnits")}</span>
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("listings.searchUnits")} className="h-9 w-full rounded-lg border border-input bg-card ps-9 pe-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm" />
              </label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="h-9 w-[160px]" aria-label={t("listings.status")}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("common.all")}</SelectItem>
                  {STATUSES.map((s) => <SelectItem key={s} value={s}>{t(`listings.st.${s}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {units.length === 0 ? (
              <div className="rounded-xl border bg-card"><EmptyState icon={Building2} title={t("listings.emptyUnitsTitle")} body={t("listings.emptyUnitsBody")} /></div>
            ) : (
              <div className="overflow-x-auto rounded-xl border bg-card">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-secondary text-xs text-text-2 [&>th]:h-9 [&>th]:whitespace-nowrap [&>th]:px-3 [&>th]:text-start [&>th]:font-medium">
                      <th>{t("listings.ref")}</th>
                      <th>{t("listings.location")}</th>
                      <th>{t("listings.type")}</th>
                      <th className="!text-end">{t("listings.size")}</th>
                      <th className="!text-end">{t("listings.price")}</th>
                      <th className="!text-end">{t("listings.psf")}</th>
                      <th>{t("listings.status")}</th>
                      <th>{t("listings.permit")}</th>
                      <th>{t("listings.agent")}</th>
                      <th><span className="sr-only">{t("common.edit")}</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {units.map((p) => {
                      const ps = permitState(p);
                      return (
                        <tr key={p.id} className="border-b last:border-0 [&>td]:h-row [&>td]:px-3">
                          <td className="num whitespace-nowrap font-medium">{p.reference ?? "—"}</td>
                          <td>
                            {[p.community, p.building, p.unit_number].filter(Boolean).join(" · ") || "—"}
                            {p.project_id && <span className="block text-xs text-muted-foreground">{projectName(p.project_id)}</span>}
                          </td>
                          <td className="whitespace-nowrap">
                            {t(`listings.pt.${p.property_type}`)}
                            {p.bedrooms != null && <span className="text-muted-foreground"> · {p.bedrooms} BR</span>}
                            <span className="block text-xs text-muted-foreground">{t(`listings.${p.listing_type}`)}</span>
                          </td>
                          <td className="num text-end">{p.size_sqft != null ? formatNumber(Number(p.size_sqft)) : "—"}</td>
                          <td className="num whitespace-nowrap text-end">{p.price_aed != null ? formatNumber(Number(p.price_aed)) : "—"}</td>
                          <td className="num text-end">{p.price_aed && p.size_sqft ? formatNumber(Math.round(Number(p.price_aed) / Number(p.size_sqft))) : "—"}</td>
                          <td className="whitespace-nowrap">{t(`listings.st.${p.status}`)}</td>
                          <td className="whitespace-nowrap">
                            <span className="num">{p.trakheesi_permit ?? "—"}</span>
                            {ps && (
                              <span className={cn("mt-0.5 flex items-center gap-1 text-xs font-medium", ps === "expired" ? "text-destructive" : "text-warning")}>
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                {ps === "expired" ? t("listings.permitExpired") : t("listings.permitSoon")}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap">{nameOf(p.listing_agent_id) ?? "—"}</td>
                          <td className="whitespace-nowrap text-end">
                            {canEditUnit(p) && (
                              <Button variant="ghost" size="icon-sm" onClick={() => openUnit(p)} aria-label={`${t("common.edit")} ${p.reference ?? p.building ?? ""}`}>
                                <Pencil className="h-4 w-4" />
                              </Button>
                            )}
                            {privileged && (
                              <Button variant="ghost" size="icon-sm" onClick={() => setDel({ kind: "unit", id: p.id })} aria-label={`${t("common.delete")} ${p.reference ?? p.building ?? ""}`}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : tab === "projects" ? (
          (projects.data ?? []).length === 0 ? (
            <div className="rounded-xl border bg-card"><EmptyState icon={Layers} title={t("listings.emptyProjectsTitle")} body={t("listings.emptyProjectsBody")} /></div>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {projects.data!.map((p) => {
                const plan = (p.payment_plan ?? {}) as Partial<PaymentPlan>;
                return (
                  <li key={p.id} className="space-y-2 rounded-xl border bg-card p-4">
                    <div className="flex items-start gap-2">
                      <div className="flex-1">
                        <p className="font-semibold">{p.name}</p>
                        <p className="text-sm text-text-2">{[p.developer, p.community].filter(Boolean).join(" · ")}</p>
                      </div>
                      {privileged && (
                        <>
                          <Button variant="ghost" size="icon-sm" onClick={() => openProject(p)} aria-label={`${t("common.edit")} ${p.name}`}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon-sm" onClick={() => setDel({ kind: "project", id: p.id })} aria-label={`${t("common.delete")} ${p.name}`}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </>
                      )}
                    </div>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                      <dt className="text-muted-foreground">{t("listings.startingPrice")}</dt>
                      <dd className="num">{formatAED(p.starting_price_aed)}</dd>
                      <dt className="text-muted-foreground">{t("listings.handover")}</dt>
                      <dd>{p.handover_quarter ?? "—"}</dd>
                      <dt className="text-muted-foreground">{t("listings.plan")}</dt>
                      <dd className="num">
                        {plan.booking ?? 0}/{plan.construction ?? 0}/{plan.handover ?? 0}
                        {plan.post_handover ? `/${plan.post_handover}` : ""}
                      </dd>
                    </dl>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setCalc(p);
                        setCalcPrice(p.starting_price_aed != null ? String(p.starting_price_aed) : "");
                      }}
                    >
                      {t("listings.calc")}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )
        ) : (brochures.data ?? []).length === 0 ? (
          <div className="rounded-xl border bg-card"><EmptyState icon={FileText} title={t("listings.emptyMediaTitle")} body={t("listings.emptyMediaBody")} /></div>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {brochures.data!.map((b) => (
              <li key={b.id} className="flex items-center gap-3 px-4 py-3">
                <FileText className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{b.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {t(`lang.${b.language}`)}
                    {b.project_id ? ` · ${projectName(b.project_id) ?? ""}` : ""} · {formatDate(b.created_at, { day: "numeric", month: "short", year: "numeric" })}
                  </p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => void openFile(b.storage_path)}>{t("listings.open")}</Button>
                {privileged && (
                  <Button variant="ghost" size="icon-sm" onClick={() => setDel({ kind: "brochure", id: b.id, path: b.storage_path })} aria-label={`${t("common.delete")} ${b.title}`}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <Dialog open={!!unit} onOpenChange={(o) => !o && setUnit(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{unit?.id ? t("common.edit") : t("listings.addUnit")}</DialogTitle></DialogHeader>
          {unit && (
            <form id="unit-form" className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void saveUnit(); }}>
              {field(unit, setUnit, "reference", t("listings.ref"))}
              {select(unit, setUnit, "listing_type", t("listings.listingType"), [{ value: "sale", label: t("listings.sale") }, { value: "rent", label: t("listings.rent") }])}
              {field(unit, setUnit, "community", t("listings.community"))}
              {field(unit, setUnit, "building", t("listings.building"))}
              {field(unit, setUnit, "unit_number", t("listings.unit"))}
              {select(unit, setUnit, "property_type", t("listings.type"), TYPES.map((x) => ({ value: x, label: t(`listings.pt.${x}`) })))}
              {field(unit, setUnit, "bedrooms", t("listings.beds"), { type: "number", min: 0, inputMode: "numeric" })}
              {field(unit, setUnit, "size_sqft", t("listings.size"), { type: "number", min: 1, inputMode: "decimal" })}
              {field(unit, setUnit, "price_aed", t("listings.price"), { type: "number", min: 0, inputMode: "numeric" })}
              {select(unit, setUnit, "status", t("listings.status"), STATUSES.map((x) => ({ value: x, label: t(`listings.st.${x}`) })))}
              {field(unit, setUnit, "trakheesi_permit", t("listings.permit"), { dir: "ltr" })}
              {field(unit, setUnit, "permit_expires", t("listings.permitExpires"), { type: "date" })}
              {select(unit, setUnit, "listing_agent_id", t("listings.agent"), members.map((m) => ({ value: m.id, label: m.full_name })))}
              {select(unit, setUnit, "project_id", t("listings.forProject"), [{ value: "", label: t("listings.none") }, ...(projects.data ?? []).map((p) => ({ value: p.id, label: p.name }))])}
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="f-description">{t("listings.description")}</Label>
                <Textarea id="f-description" dir="auto" rows={3} value={unit.description} onChange={(e) => setUnit({ ...unit, description: e.target.value })} />
              </div>
            </form>
          )}
          <DialogFooter>
            <Button variant="secondary" onClick={() => setUnit(null)}>{t("common.cancel")}</Button>
            <Button type="submit" form="unit-form" disabled={propW.create.isPending || propW.update.isPending}>{t("common.save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!project} onOpenChange={(o) => !o && setProject(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader><DialogTitle>{project?.id ? project.name : t("listings.addProject")}</DialogTitle></DialogHeader>
          {project && (
            <form id="project-form" className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void saveProject(); }}>
              {field(project, setProject, "name", t("listings.projectName"), { required: true })}
              {field(project, setProject, "developer", t("listings.developer"))}
              {field(project, setProject, "community", t("listings.community"))}
              {field(project, setProject, "handover_quarter", t("listings.handover"), { placeholder: "Q4 2029" })}
              {field(project, setProject, "starting_price_aed", t("listings.startingPrice"), { type: "number", min: 0, inputMode: "numeric" })}
              {field(project, setProject, "units_available", t("listings.unitsAvailable"), { type: "number", min: 0, inputMode: "numeric" })}
              <fieldset className="grid gap-3 rounded-lg border p-3 sm:col-span-2 sm:grid-cols-4">
                <legend className="px-1 text-sm font-medium">{t("listings.plan")}</legend>
                {field(project, setProject, "booking", t("listings.planBooking"), { type: "number", min: 0, max: 100, inputMode: "numeric" })}
                {field(project, setProject, "construction", t("listings.planConstruction"), { type: "number", min: 0, max: 100, inputMode: "numeric" })}
                {field(project, setProject, "handover", t("listings.planHandover"), { type: "number", min: 0, max: 100, inputMode: "numeric" })}
                {field(project, setProject, "post_handover", t("listings.planPost"), { type: "number", min: 0, max: 100, inputMode: "numeric" })}
                <p className={cn("text-xs sm:col-span-4", planTotal(projectPlan(project)) === 100 ? "text-muted-foreground" : "text-destructive")} role="status">
                  {planTotal(projectPlan(project))}% · {t("listings.planMustTotal")}
                </p>
              </fieldset>
            </form>
          )}
          <DialogFooter>
            <Button variant="secondary" onClick={() => setProject(null)}>{t("common.cancel")}</Button>
            <Button type="submit" form="project-form" disabled={projW.create.isPending || projW.update.isPending}>{t("common.save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!upload} onOpenChange={(o) => !o && setUpload(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{t("listings.upload")}</DialogTitle></DialogHeader>
          {upload && (
            <form id="upload-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); void doUpload(); }}>
              <div className="space-y-1.5">
                <Label htmlFor="b-title">{t("listings.brochureTitle")}</Label>
                <Input id="b-title" required value={upload.title} onChange={(e) => setUpload({ ...upload, title: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="b-lang">{t("tpl.language")}</Label>
                  <Select value={upload.language} onValueChange={(v) => setUpload({ ...upload, language: v })}>
                    <SelectTrigger id="b-lang"><SelectValue /></SelectTrigger>
                    <SelectContent>{LANGS.map((l) => <SelectItem key={l} value={l}>{t(`lang.${l}`)}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="b-project">{t("listings.forProject")}</Label>
                  <Select value={upload.project_id || "__none"} onValueChange={(v) => setUpload({ ...upload, project_id: v === "__none" ? "" : v })}>
                    <SelectTrigger id="b-project"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">{t("listings.none")}</SelectItem>
                      {(projects.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="b-file">{t("listings.file")}</Label>
                <Input id="b-file" type="file" accept="application/pdf" required onChange={(e) => setUpload({ ...upload, file: e.target.files?.[0] ?? null })} />
              </div>
            </form>
          )}
          <DialogFooter>
            <Button variant="secondary" onClick={() => setUpload(null)}>{t("common.cancel")}</Button>
            <Button type="submit" form="upload-form" disabled={uploading}>{uploading ? t("common.saving") : t("listings.upload")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={!!calc} onOpenChange={(o) => !o && setCalc(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader className="text-start"><SheetTitle>{t("listings.calc")} · {calc?.name}</SheetTitle></SheetHeader>
          {calc && (() => {
            const plan = (calc.payment_plan ?? {}) as Partial<PaymentPlan>;
            const s = schedule(Number(calcPrice) || 0, plan);
            const rows: [string, number, number | undefined][] = [
              [t("listings.planBooking"), s.booking, plan.booking],
              [t("listings.calcDld"), s.dld, 4],
              [t("listings.planConstruction"), s.construction, plan.construction],
              [t("listings.planHandover"), s.handover, plan.handover],
              ...(plan.post_handover ? ([[t("listings.planPost"), s.post_handover, plan.post_handover]] as [string, number, number][]) : []),
            ];
            return (
              <div className="mt-4 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="calc-price">{t("listings.calcPrice")}</Label>
                  <Input id="calc-price" type="number" inputMode="numeric" min={0} value={calcPrice} onChange={(e) => setCalcPrice(e.target.value)} />
                </div>
                <dl className="divide-y rounded-lg border">
                  {rows.map(([label, amount, pct]) => (
                    <div key={label} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                      <dt className="flex-1">{label.replace(" %", "")} <span className="num text-muted-foreground">({pct ?? 0}%)</span></dt>
                      <dd className="num font-medium">{formatAED(amount)}</dd>
                    </div>
                  ))}
                  <div className="flex items-center gap-3 bg-secondary px-3 py-2.5 text-sm font-semibold">
                    <dt className="flex-1">{t("listings.calcBeforeKeys")}</dt>
                    <dd className="num">{formatAED(s.beforeKeys)}</dd>
                  </div>
                </dl>
              </div>
            );
          })()}
        </SheetContent>
      </Sheet>

      <ConfirmDelete
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        title={t("common.delete")}
        body={t("listings.deleteBody")}
        onConfirm={() => void confirmDelete()}
      />
    </AppLayout>
  );
}
