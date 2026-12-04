import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDelete } from "@/components/crm/ConfirmDelete";
import { supabase } from "@/integrations/supabase/client";
import { DEAL_STAGES, useDealWrites, usePrivileged, type Deal } from "@/hooks/useCrmTables";
import { useAuth } from "@/hooks/useAuth";
import { useTeamDirectory } from "@/hooks/useTeamDirectory";
import { leadSearchFilter } from "@/lib/leadSearch";
import { useI18n } from "@/i18n";

const TYPES = ["offplan", "resale", "rental"] as const;

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  deal?: Deal | null;
  /** Prefill the lead when creating from a lead profile. */
  lead?: { id: string; full_name: string; preferred_area?: string | null; budget_max?: number | null };
}

type Form = {
  title: string;
  lead_id: string | null;
  lead_name: string;
  deal_type: string;
  stage: string;
  value_aed: string;
  commission_pct: string;
  expected_close: string;
  community: string;
  next_step: string;
  next_step_due: string;
  owner_id: string;
  lost_reason: string;
};

const toLocalInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");

/** Create or edit a deal. The lead picker searches by name or phone. */
export function DealDialog({ open, onOpenChange, deal, lead }: Props) {
  const { t } = useI18n();
  const { user } = useAuth();
  const privileged = usePrivileged();
  const { members } = useTeamDirectory();
  const { create, update, remove } = useDealWrites();
  const [form, setForm] = useState<Form | null>(null);
  const [leadQ, setLeadQ] = useState("");
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLeadQ("");
    setForm({
      title: deal?.title ?? "",
      lead_id: deal?.lead_id ?? lead?.id ?? null,
      lead_name: lead?.full_name ?? "",
      deal_type: deal?.deal_type ?? "resale",
      stage: deal?.stage ?? "viewing",
      value_aed: deal?.value_aed != null ? String(deal.value_aed) : lead?.budget_max ? String(lead.budget_max) : "",
      commission_pct: deal?.commission_pct != null ? String(deal.commission_pct) : "2",
      expected_close: deal?.expected_close ?? "",
      community: deal?.community ?? lead?.preferred_area ?? "",
      next_step: deal?.next_step ?? "",
      next_step_due: toLocalInput(deal?.next_step_due ?? null),
      owner_id: deal?.owner_id ?? user?.id ?? "",
      lost_reason: deal?.lost_reason ?? "",
    });
  }, [open, deal, lead, user?.id]);

  // Name of the linked lead when editing an existing deal.
  const linked = useQuery({
    queryKey: ["deal-lead-name", form?.lead_id],
    enabled: open && !!form?.lead_id && !form?.lead_name,
    queryFn: async () => {
      const { data } = await supabase.from("leads").select("full_name").eq("id", form!.lead_id!).maybeSingle();
      return data?.full_name ?? "";
    },
  });
  const filter = leadSearchFilter(leadQ);
  const results = useQuery({
    queryKey: ["deal-lead-search", filter],
    enabled: open && !!filter,
    queryFn: async () => {
      const { data, error } = await supabase.from("leads").select("id, full_name, phone").or(filter!).limit(6);
      if (error) throw error;
      return data ?? [];
    },
  });

  if (!form) return null;
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  const num = (v: string) => (v.trim() === "" ? null : Number(v));

  const save = async () => {
    const row = {
      title: form.title.trim(),
      lead_id: form.lead_id,
      deal_type: form.deal_type,
      stage: form.stage,
      value_aed: num(form.value_aed),
      commission_pct: num(form.commission_pct),
      expected_close: form.expected_close || null,
      community: form.community.trim() || null,
      next_step: form.next_step.trim() || null,
      next_step_due: form.next_step_due ? new Date(form.next_step_due).toISOString() : null,
      owner_id: form.owner_id || user?.id || null,
      lost_reason: form.stage === "lost" ? form.lost_reason.trim() || null : null,
    };
    try {
      if (deal) await update.mutateAsync({ id: deal.id, patch: row });
      else await create.mutateAsync(row);
      toast.success(deal ? t("deals.updated") : t("deals.created"));
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const leadLabel = form.lead_name || linked.data || "";
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{deal ? deal.title : t("deals.new")}</DialogTitle>
          </DialogHeader>
          <form
            id="deal-form"
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="d-title">{t("deals.fTitle")}</Label>
              <Input id="d-title" required value={form.title} placeholder={t("deals.fTitleHint")} onChange={(e) => set({ title: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="d-lead">{t("deals.fLead")}</Label>
              {form.lead_id && leadLabel ? (
                <div className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                  <span className="flex-1">{leadLabel}</span>
                  {!lead && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => set({ lead_id: null, lead_name: "" })}>
                      {t("common.edit")}
                    </Button>
                  )}
                </div>
              ) : (
                <>
                  <Input id="d-lead" value={leadQ} placeholder={t("deals.fLeadSearch")} onChange={(e) => setLeadQ(e.target.value)} autoComplete="off" />
                  {(results.data ?? []).length > 0 && (
                    <ul className="rounded-md border" role="listbox" aria-label={t("deals.fLead")}>
                      {results.data!.map((l) => (
                        <li key={l.id}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={false}
                            className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm hover:bg-secondary"
                            onClick={() => set({ lead_id: l.id, lead_name: l.full_name })}
                          >
                            <span className="flex-1">{l.full_name}</span>
                            <bdi dir="ltr" className="num text-xs text-muted-foreground">{l.phone}</bdi>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="d-type">{t("deals.fType")}</Label>
                <Select value={form.deal_type} onValueChange={(v) => set({ deal_type: v })}>
                  <SelectTrigger id="d-type"><SelectValue /></SelectTrigger>
                  <SelectContent>{TYPES.map((x) => <SelectItem key={x} value={x}>{t(`deals.type.${x}`)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-stage">{t("deals.colStage")}</Label>
                <Select value={form.stage} onValueChange={(v) => set({ stage: v })}>
                  <SelectTrigger id="d-stage"><SelectValue /></SelectTrigger>
                  <SelectContent>{DEAL_STAGES.map((x) => <SelectItem key={x} value={x}>{t(`deals.stage.${x}`)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-value">{t("deals.fValue")}</Label>
                <Input id="d-value" type="number" inputMode="numeric" min={0} value={form.value_aed} onChange={(e) => set({ value_aed: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-comm">{t("deals.fCommission")}</Label>
                <Input id="d-comm" type="number" inputMode="decimal" min={0} max={100} step="0.1" value={form.commission_pct} onChange={(e) => set({ commission_pct: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-close">{t("deals.fClose")}</Label>
                <Input id="d-close" type="date" value={form.expected_close} onChange={(e) => set({ expected_close: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-comm-area">{t("deals.fCommunity")}</Label>
                <Input id="d-comm-area" value={form.community} onChange={(e) => set({ community: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="d-next">{t("deals.fNext")}</Label>
                <Input id="d-next" value={form.next_step} onChange={(e) => set({ next_step: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-next-due">{t("deals.fNextDue")}</Label>
                <Input id="d-next-due" type="datetime-local" value={form.next_step_due} onChange={(e) => set({ next_step_due: e.target.value })} />
              </div>
            </div>
            {privileged && (
              <div className="space-y-1.5">
                <Label htmlFor="d-owner">{t("deals.fOwner")}</Label>
                <Select value={form.owner_id} onValueChange={(v) => set({ owner_id: v })}>
                  <SelectTrigger id="d-owner"><SelectValue /></SelectTrigger>
                  <SelectContent>{members.map((m) => <SelectItem key={m.id} value={m.id}>{m.full_name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            {form.stage === "lost" && (
              <div className="space-y-1.5">
                <Label htmlFor="d-lost">{t("deals.fLostReason")}</Label>
                <Input id="d-lost" value={form.lost_reason} onChange={(e) => set({ lost_reason: e.target.value })} />
              </div>
            )}
          </form>
          <DialogFooter className="gap-2">
            {deal && privileged && (
              <Button type="button" variant="ghost" className="me-auto text-destructive" onClick={() => setConfirm(true)}>
                {t("common.delete")}
              </Button>
            )}
            <Button variant="secondary" onClick={() => onOpenChange(false)}>{t("common.cancel")}</Button>
            <Button type="submit" form="deal-form" disabled={create.isPending || update.isPending}>{t("common.save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDelete
        open={confirm}
        onOpenChange={setConfirm}
        title={t("deals.deleteTitle")}
        body={t("deals.deleteBody")}
        onConfirm={() =>
          deal &&
          remove
            .mutateAsync(deal.id)
            .then(() => onOpenChange(false))
            .catch((e: Error) => toast.error(e.message))
        }
      />
    </>
  );
}
