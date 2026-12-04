import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, Plus, ShieldOff, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { SettingsTabs } from "@/components/layout/SectionTabs";
import { EmptyState, ErrorState, LoadingRows } from "@/components/crm/States";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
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
import { PURPOSES } from "@/components/campaigns/campaignConfig";
import { useAuth } from "@/hooks/useAuth";
import { useTeamDirectory } from "@/hooks/useTeamDirectory";
import { useCallingPolicy, useCallingPolicyHistory, useSaveCallingPolicy, type BlockedPeriod, type CallingPolicyRow } from "@/hooks/useCallingPolicy";
import { changedFields, describeValue, disclosureWarnings, validatePolicy, type PolicyField } from "@/lib/callingPolicy";
import { useI18n } from "@/i18n";
import type { Json } from "@/integrations/supabase/types";

interface Form {
  call_window_start: string;
  call_window_end: string;
  use_destination_time_zone: boolean;
  default_time_zone: string;
  overrides: { code: string; zone: string }[];
  allowed_weekdays: number[];
  blocked_periods: (BlockedPeriod & { codes: string })[];
  blocked_dates: string[];
  max_attempts_per_day: string;
  max_attempts_per_week: string;
  cap_period: string;
  consent_required_purposes: string[];
  recording_enabled: boolean;
  disclosure_text: string;
  objection_action: string;
  delete_recording_on_objection: boolean;
  recording_retention_days: string;
  staff_numbers_bypass: boolean;
}

const hhmm = (t: string | null | undefined) => (t ?? "").slice(0, 5);
const DAYS = [0, 1, 2, 3, 4, 5, 6];

function toForm(p: CallingPolicyRow): Form {
  return {
    call_window_start: hhmm(p.call_window_start),
    call_window_end: hhmm(p.call_window_end),
    use_destination_time_zone: p.use_destination_time_zone,
    default_time_zone: p.default_time_zone,
    overrides: Object.entries((p.time_zone_overrides ?? {}) as Record<string, string>).map(([code, zone]) => ({ code, zone })),
    allowed_weekdays: [...(p.allowed_weekdays ?? [])].sort(),
    blocked_periods: ((p.blocked_periods ?? []) as unknown as BlockedPeriod[]).map((b) => ({ ...b, start: hhmm(b.start), end: hhmm(b.end), codes: (b.country_codes ?? []).join(", ") })),
    blocked_dates: [...(p.blocked_dates ?? [])].sort(),
    max_attempts_per_day: p.max_attempts_per_day == null ? "" : String(p.max_attempts_per_day),
    max_attempts_per_week: p.max_attempts_per_week == null ? "" : String(p.max_attempts_per_week),
    cap_period: p.cap_period,
    consent_required_purposes: p.consent_required_purposes ?? [],
    recording_enabled: p.recording_enabled,
    disclosure_text: p.disclosure_text ?? "",
    objection_action: p.objection_action,
    delete_recording_on_objection: p.delete_recording_on_objection,
    recording_retention_days: String(p.recording_retention_days),
    staff_numbers_bypass: p.staff_numbers_bypass,
  };
}

function toRow(f: Form) {
  const n = (v: string) => (v.trim() === "" ? null : Number(v));
  return {
    call_window_start: f.call_window_start,
    call_window_end: f.call_window_end,
    use_destination_time_zone: f.use_destination_time_zone,
    default_time_zone: f.default_time_zone.trim(),
    time_zone_overrides: Object.fromEntries(f.overrides.filter((o) => o.code.trim()).map((o) => [o.code.trim(), o.zone.trim()])),
    allowed_weekdays: [...f.allowed_weekdays].sort(),
    blocked_periods: f.blocked_periods.map(({ codes, ...b }) => ({
      label: b.label?.trim() || undefined,
      weekdays: b.weekdays ?? [],
      start: b.start,
      end: b.end,
      country_codes: codes.split(",").map((c) => c.trim().replace(/^\+/, "")).filter(Boolean),
    })),
    blocked_dates: [...new Set(f.blocked_dates.filter(Boolean))].sort(),
    max_attempts_per_day: n(f.max_attempts_per_day),
    max_attempts_per_week: n(f.max_attempts_per_week),
    cap_period: f.cap_period,
    consent_required_purposes: f.consent_required_purposes,
    recording_enabled: f.recording_enabled,
    disclosure_text: f.disclosure_text,
    objection_action: f.objection_action,
    delete_recording_on_objection: f.delete_recording_on_objection,
    recording_retention_days: Number(f.recording_retention_days),
    staff_numbers_bypass: f.staff_numbers_bypass,
  };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = `sec-${title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <section aria-labelledby={id} className="space-y-4 rounded-xl border bg-card p-5">
      <h2 id={id} className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Field({ id, label, help, children }: { id: string; label: string; help?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {help && <p id={`${id}-help`} className="text-xs text-muted-foreground">{help}</p>}
    </div>
  );
}

/** Settings > Calling policy: admins edit the single policy row, managers read it, agents never see it. */
export default function CallingPolicy() {
  const { t, formatDate } = useI18n();
  const { isAdmin, isManager } = useAuth();
  const { nameOf } = useTeamDirectory();
  const canSee = isAdmin || isManager;
  const policy = useCallingPolicy();
  const history = useCallingPolicyHistory(canSee);
  const save = useSaveCallingPolicy();
  const [form, setForm] = useState<Form | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const zones = useMemo(() => {
    try {
      return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    if (policy.data) setForm(toForm(policy.data));
  }, [policy.data]);

  const readOnly = !isAdmin;
  const row = form ? toRow(form) : null;
  const changes: PolicyField[] = policy.data && row ? changedFields(policy.data as unknown as Record<string, unknown>, row) : [];
  const problems = row ? validatePolicy(row) : [];
  const warnings = form ? disclosureWarnings(form.disclosure_text, form.recording_enabled) : [];
  const set = (patch: Partial<Form>) => form && setForm({ ...form, ...patch });

  const doSave = async () => {
    if (!row) return;
    setDbError(null);
    try {
      await save.mutateAsync({ ...row, time_zone_overrides: row.time_zone_overrides as Json, blocked_periods: row.blocked_periods as unknown as Json });
      toast.success(t("cp.saved"));
    } catch (e) {
      const err = e as { message?: string; details?: string; hint?: string };
      setDbError([err.message, err.details, err.hint].filter(Boolean).join(" "));
    }
  };

  const dayToggle = (days: number[], d: number) => (days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort());

  const body = () => {
    if (!canSee) return <EmptyState icon={ShieldOff} title={t("cp.noAccess")} />;
    if (policy.isLoading) return <LoadingRows rows={6} />;
    if (policy.error) {
      const missing = /relation .* does not exist|calling_policy/i.test(String((policy.error as Error).message ?? ""));
      return missing ? <EmptyState icon={ShieldOff} title={t("cp.notSetUp")} /> : <ErrorState error={policy.error} onRetry={() => void policy.refetch()} />;
    }
    if (!form) return <EmptyState icon={ShieldOff} title={t("cp.notSetUp")} />;
    return (
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (problems.length) return;
          if (!changes.length) return toast.info(t("cp.unchanged"));
          setConfirm(true);
        }}
      >
        <fieldset disabled={readOnly} className="space-y-5">
          <Section title={t("cp.hours")}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="cp-start" label={t("cp.windowStart")} help={t("cp.windowHelp")}>
                <Input id="cp-start" type="time" value={form.call_window_start} onChange={(e) => set({ call_window_start: e.target.value })} aria-describedby="cp-start-help" className="w-36" />
              </Field>
              <Field id="cp-end" label={t("cp.windowEnd")}>
                <Input id="cp-end" type="time" value={form.call_window_end} onChange={(e) => set({ call_window_end: e.target.value })} className="w-36" />
              </Field>
            </div>
            <div className="flex items-start gap-3">
              <Switch id="cp-dest" checked={form.use_destination_time_zone} onCheckedChange={(v) => set({ use_destination_time_zone: v })} aria-describedby="cp-dest-help" />
              <div>
                <Label htmlFor="cp-dest">{t("cp.useDest")}</Label>
                <p id="cp-dest-help" className="text-xs text-muted-foreground">{t("cp.useDestHelp")}</p>
              </div>
            </div>
            <Field id="cp-tz" label={t("cp.defaultTz")} help={t("cp.defaultTzHelp")}>
              <Input id="cp-tz" list="cp-zones" dir="ltr" value={form.default_time_zone} onChange={(e) => set({ default_time_zone: e.target.value })} aria-describedby="cp-tz-help" className="max-w-xs" />
            </Field>
            <datalist id="cp-zones">{zones.map((z) => <option key={z} value={z} />)}</datalist>

            <div className="space-y-2">
              <p className="text-sm font-medium">{t("cp.overrides")}</p>
              <p className="text-xs text-muted-foreground">{t("cp.overridesHelp")}</p>
              {form.overrides.map((o, i) => (
                <div key={i} className="flex flex-wrap items-end gap-2">
                  <Field id={`cp-oc-${i}`} label={t("cp.countryCode")}>
                    <Input id={`cp-oc-${i}`} dir="ltr" inputMode="numeric" className="w-24" value={o.code} onChange={(e) => set({ overrides: form.overrides.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)) })} />
                  </Field>
                  <Field id={`cp-oz-${i}`} label={t("cp.timeZone")}>
                    <Input id={`cp-oz-${i}`} dir="ltr" list="cp-zones" className="w-56" value={o.zone} onChange={(e) => set({ overrides: form.overrides.map((x, j) => (j === i ? { ...x, zone: e.target.value } : x)) })} />
                  </Field>
                  <Button type="button" variant="ghost" size="icon" aria-label={`${t("cp.remove")} ${o.code}`} onClick={() => set({ overrides: form.overrides.filter((_, j) => j !== i) })}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="secondary" size="sm" onClick={() => set({ overrides: [...form.overrides, { code: "", zone: "" }] })}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t("cp.addOverride")}
              </Button>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t("cp.weekdays")}</legend>
              <p className="text-xs text-muted-foreground">{t("cp.weekdaysHelp")}</p>
              <div className="flex flex-wrap gap-2">
                {DAYS.map((d) => (
                  <label key={d} className="flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm">
                    <Checkbox checked={form.allowed_weekdays.includes(d)} onCheckedChange={() => set({ allowed_weekdays: dayToggle(form.allowed_weekdays, d) })} />
                    {t(`cp.day${d}`)}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="space-y-2">
              <p className="text-sm font-medium">{t("cp.blockedPeriods")}</p>
              <p className="text-xs text-muted-foreground">{t("cp.blockedPeriodsHelp")}</p>
              {form.blocked_periods.map((b, i) => {
                const upd = (patch: Partial<Form["blocked_periods"][number]>) => set({ blocked_periods: form.blocked_periods.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                return (
                  <div key={i} className="space-y-2 rounded-lg border p-3">
                    <div className="flex flex-wrap items-end gap-2">
                      <Field id={`cp-bl-${i}`} label={t("cp.label")}>
                        <Input id={`cp-bl-${i}`} className="w-44" value={b.label ?? ""} onChange={(e) => upd({ label: e.target.value })} />
                      </Field>
                      <Field id={`cp-bs-${i}`} label={t("cp.from")}>
                        <Input id={`cp-bs-${i}`} type="time" className="w-32" value={b.start} onChange={(e) => upd({ start: e.target.value })} />
                      </Field>
                      <Field id={`cp-be-${i}`} label={t("cp.until")}>
                        <Input id={`cp-be-${i}`} type="time" className="w-32" value={b.end} onChange={(e) => upd({ end: e.target.value })} />
                      </Field>
                      <Field id={`cp-bc-${i}`} label={t("cp.codes")}>
                        <Input id={`cp-bc-${i}`} dir="ltr" className="w-40" value={b.codes} onChange={(e) => upd({ codes: e.target.value })} />
                      </Field>
                      <Button type="button" variant="ghost" size="icon" aria-label={`${t("cp.remove")} ${b.label ?? ""}`} onClick={() => set({ blocked_periods: form.blocked_periods.filter((_, j) => j !== i) })}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-2" role="group" aria-label={`${t("cp.weekdays")} · ${b.label ?? ""}`}>
                      {DAYS.map((d) => (
                        <label key={d} className="flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs">
                          <Checkbox checked={(b.weekdays ?? []).includes(d)} onCheckedChange={() => upd({ weekdays: dayToggle(b.weekdays ?? [], d) })} />
                          {t(`cp.day${d}`)}
                        </label>
                      ))}
                      {!(b.weekdays ?? []).length && <span className="text-xs text-muted-foreground">{t("cp.everyDay")}</span>}
                    </div>
                  </div>
                );
              })}
              <Button type="button" variant="secondary" size="sm" onClick={() => set({ blocked_periods: [...form.blocked_periods, { label: "", weekdays: [], start: "12:00", end: "13:00", codes: "" }] })}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t("cp.addPeriod")}
              </Button>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">{t("cp.blockedDates")}</p>
              <p className="text-xs text-muted-foreground">{t("cp.blockedDatesHelp")}</p>
              {form.blocked_dates.length === 0 && <p className="text-sm text-muted-foreground">{t("cp.noDates")}</p>}
              <ul className="flex flex-wrap gap-2">
                {form.blocked_dates.map((d, i) => (
                  <li key={i} className="flex items-center gap-1">
                    <Input type="date" aria-label={t("cp.blockedDates")} className="w-40" value={d} onChange={(e) => set({ blocked_dates: form.blocked_dates.map((x, j) => (j === i ? e.target.value : x)) })} />
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`${t("cp.remove")} ${d}`} onClick={() => set({ blocked_dates: form.blocked_dates.filter((_, j) => j !== i) })}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
              </ul>
              <Button type="button" variant="secondary" size="sm" onClick={() => set({ blocked_dates: [...form.blocked_dates, ""] })}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t("cp.addDate")}
              </Button>
            </div>
          </Section>

          <Section title={t("cp.limits")}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="cp-day" label={t("cp.perDay")} help={t("cp.noLimit")}>
                <Input id="cp-day" type="number" min={1} inputMode="numeric" className="w-28" value={form.max_attempts_per_day} onChange={(e) => set({ max_attempts_per_day: e.target.value })} aria-describedby="cp-day-help" />
              </Field>
              <Field id="cp-week" label={t("cp.perWeek")} help={t("cp.noLimit")}>
                <Input id="cp-week" type="number" min={1} inputMode="numeric" className="w-28" value={form.max_attempts_per_week} onChange={(e) => set({ max_attempts_per_week: e.target.value })} aria-describedby="cp-week-help" />
              </Field>
            </div>
            <Field id="cp-cap" label={t("cp.capPeriod")}>
              <Select value={form.cap_period} onValueChange={(v) => set({ cap_period: v })} disabled={readOnly}>
                <SelectTrigger id="cp-cap" className="max-w-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="rolling">{t("cp.rolling")}</SelectItem>
                  <SelectItem value="calendar">{t("cp.calendar")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <div className="flex items-start gap-3">
              <Switch id="cp-staff" checked={form.staff_numbers_bypass} onCheckedChange={(v) => set({ staff_numbers_bypass: v })} aria-describedby="cp-staff-help" />
              <div>
                <Label htmlFor="cp-staff">{t("cp.staffBypass")}</Label>
                <p id="cp-staff-help" className="text-xs text-muted-foreground">{t("cp.staffBypassHelp")}</p>
              </div>
            </div>
          </Section>

          <Section title={t("cp.consent")}>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t("cp.consentPurposes")}</legend>
              <p className="text-xs text-muted-foreground">{t("cp.consentHelp")}</p>
              {PURPOSES.map((p) => (
                <label key={p.value} className="flex items-start gap-2 text-sm">
                  <Checkbox
                    className="mt-0.5"
                    checked={form.consent_required_purposes.includes(p.value)}
                    onCheckedChange={(v) =>
                      set({ consent_required_purposes: v === true ? [...form.consent_required_purposes, p.value] : form.consent_required_purposes.filter((x) => x !== p.value) })
                    }
                  />
                  <span>
                    <span className="font-medium">{p.label}</span>
                    <span className="block text-xs text-muted-foreground">{p.description}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          </Section>

          <Section title={t("cp.recording")}>
            <div className="flex items-start gap-3">
              <Switch id="cp-rec" checked={form.recording_enabled} onCheckedChange={(v) => set({ recording_enabled: v })} aria-describedby="cp-rec-help" />
              <div>
                <Label htmlFor="cp-rec">{t("cp.recordingEnabled")}</Label>
                <p id="cp-rec-help" className="text-xs text-muted-foreground">{t("cp.recordingHelp")}</p>
              </div>
            </div>
            <Field id="cp-disc" label={t("cp.disclosure")} help={t("cp.disclosureHelp")}>
              <Textarea id="cp-disc" dir="auto" rows={3} value={form.disclosure_text} onChange={(e) => set({ disclosure_text: e.target.value })} aria-describedby="cp-disc-help cp-disc-warn" />
            </Field>
            {warnings.length > 0 && (
              <ul id="cp-disc-warn" className="space-y-1 rounded-lg bg-warning-bg p-3 text-sm text-warning" role="status">
                {warnings.map((w) => (
                  <li key={w} className="flex gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    {t(w === "no_ai" ? "cp.warnNoAi" : w === "mentions_recording_while_off" ? "cp.warnRecOff" : "cp.warnRecMissing")}
                  </li>
                ))}
              </ul>
            )}
            <Field id="cp-obj" label={t("cp.objection")}>
              <Select value={form.objection_action} onValueChange={(v) => set({ objection_action: v })} disabled={readOnly}>
                <SelectTrigger id="cp-obj" className="max-w-md"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="end_and_do_not_contact">{t("cp.objEndDnc")}</SelectItem>
                  <SelectItem value="end_call_only">{t("cp.objEnd")}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <div className="flex items-center gap-3">
              <Switch id="cp-del" checked={form.delete_recording_on_objection} onCheckedChange={(v) => set({ delete_recording_on_objection: v })} />
              <Label htmlFor="cp-del">{t("cp.deleteOnObjection")}</Label>
            </div>
            <Field id="cp-ret" label={t("cp.retention")}>
              <Input id="cp-ret" type="number" min={1} inputMode="numeric" className="w-28" value={form.recording_retention_days} onChange={(e) => set({ recording_retention_days: e.target.value })} />
            </Field>
          </Section>
        </fieldset>

        {problems.length > 0 && (
          <ul role="alert" className="space-y-1 rounded-lg bg-danger-bg p-3 text-sm text-destructive">
            {problems.map((p) => <li key={p}>{t(`cp.err.${p}`)}</li>)}
          </ul>
        )}
        {dbError && (
          <div role="alert" className="rounded-lg bg-danger-bg p-3 text-sm text-destructive">
            <p className="font-semibold">{t("cp.saveFailed")}</p>
            <p>{dbError}</p>
          </div>
        )}
        {!readOnly && (
          <div className="sticky bottom-0 flex items-center gap-3 border-t bg-background/95 py-3 backdrop-blur">
            <Button type="submit" variant="primary" disabled={save.isPending || problems.length > 0}>
              {save.isPending ? t("common.saving") : t("cp.save")}
            </Button>
            {changes.length > 0 && <span className="text-sm text-muted-foreground">{changes.map((c) => t(`cp.field.${c}`)).join(", ")}</span>}
          </div>
        )}
      </form>
    );
  };

  return (
    <AppLayout pageTitle={t("cp.title")}>
      <SettingsTabs />
      <div className="grid max-w-6xl gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <p className="text-sm text-text-2">{t("cp.intro")}</p>
          {canSee && readOnly && <p className="rounded-lg bg-secondary px-3 py-2 text-sm">{t("cp.readOnly")}</p>}
          {body()}
        </div>
        {canSee && (
          <aside aria-labelledby="cp-hist" className="h-fit rounded-xl border bg-card p-4 lg:sticky lg:top-4">
            <h2 id="cp-hist" className="mb-3 text-base font-semibold">{t("cp.history")}</h2>
            {history.isLoading ? (
              <LoadingRows rows={3} />
            ) : history.error ? (
              <ErrorState error={history.error} onRetry={() => void history.refetch()} />
            ) : (history.data ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("cp.historyEmpty")}</p>
            ) : (
              <ol className="space-y-3">
                {history.data!.map((h) => {
                  const fields = changedFields(h.old_row as Record<string, unknown>, h.new_row as Record<string, unknown>);
                  return (
                    <li key={h.id} className="text-sm">
                      <p>
                        {t("cp.changedBy", undefined, {
                          name: nameOf(h.changed_by) ?? t("cp.someone"),
                          fields: fields.map((f) => t(`cp.field.${f}`)).join(", ") || "—",
                        })}
                      </p>
                      <p className="num text-xs text-muted-foreground">{formatDate(h.changed_at, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })}</p>
                      <ul className="mt-1 space-y-0.5 text-xs text-text-2">
                        {fields.slice(0, 4).map((f) => (
                          <li key={f} dir="auto">
                            {t(`cp.field.${f}`)}: {describeValue((h.old_row as Record<string, unknown> | null)?.[f])} → {describeValue((h.new_row as Record<string, unknown> | null)?.[f])}
                          </li>
                        ))}
                      </ul>
                    </li>
                  );
                })}
              </ol>
            )}
          </aside>
        )}
      </div>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("cp.confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("cp.confirmBody")} {changes.map((c) => t(`cp.field.${c}`)).join(", ")}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {warnings.length > 0 && (
            <ul className="space-y-1 rounded-lg bg-warning-bg p-3 text-sm text-warning">
              {warnings.map((w) => (
                <li key={w}>{t(w === "no_ai" ? "cp.warnNoAi" : w === "mentions_recording_while_off" ? "cp.warnRecOff" : "cp.warnRecMissing")}</li>
              ))}
            </ul>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void doSave()}>{t("cp.save")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
