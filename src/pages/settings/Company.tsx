import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { SettingsTabs } from "@/components/layout/SectionTabs";
import { ErrorState, LoadingRows } from "@/components/crm/States";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/useAuth";
import { useCompanySetting } from "@/hooks/useCrmTables";
import { useI18n } from "@/i18n";

type CompanyInfo = { name?: string; orn?: string; address?: string; hours?: string };

/** Company details, the first-reply promise and the AI switch, stored in company_settings. */
export default function Company() {
  const { t } = useI18n();
  const { isAdmin } = useAuth();
  const company = useCompanySetting<CompanyInfo>("company");
  const sla = useCompanySetting<{ first_reply_seconds?: number; reply_seconds?: number }>("sla");
  const ai = useCompanySetting<{ enabled?: boolean }>("ai");
  const [info, setInfo] = useState<CompanyInfo>({});
  const [slaMin, setSlaMin] = useState("3");
  const [aiOn, setAiOn] = useState(false);

  useEffect(() => company.data && setInfo(company.data), [company.data]);
  useEffect(() => sla.data && setSlaMin(String(Math.round((sla.data.first_reply_seconds ?? 180) / 60))), [sla.data]);
  useEffect(() => ai.data && setAiOn(!!ai.data.enabled), [ai.data]);

  const loading = company.isLoading || sla.isLoading || ai.isLoading;
  const error = company.error || sla.error || ai.error;
  const busy = company.save.isPending || sla.save.isPending || ai.save.isPending;

  const save = async () => {
    const minutes = Math.min(120, Math.max(1, Number(slaMin) || 3));
    try {
      await Promise.all([
        company.save.mutateAsync(info),
        sla.save.mutateAsync({ ...(sla.data ?? {}), first_reply_seconds: minutes * 60 }),
        ai.save.mutateAsync({ ...(ai.data ?? {}), enabled: aiOn }),
      ]);
      toast.success(t("common.saved"));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const field = (id: keyof CompanyInfo, label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`co-${id}`}>{label}</Label>
      <Input id={`co-${id}`} value={info[id] ?? ""} disabled={!isAdmin} onChange={(e) => setInfo({ ...info, [id]: e.target.value })} />
    </div>
  );

  return (
    <AppLayout pageTitle={t("settings.company")}>
      <SettingsTabs />
      <div className="max-w-2xl">
        {loading ? (
          <LoadingRows rows={4} />
        ) : error ? (
          <ErrorState error={error} onRetry={() => [company, sla, ai].forEach((q) => void q.refetch())} />
        ) : (
          <form
            className="space-y-5 rounded-xl border bg-card p-5"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {!isAdmin && <p className="text-sm text-muted-foreground">{t("settings.adminOnly")}</p>}
            <div className="grid gap-4 sm:grid-cols-2">
              {field("name", t("settings.companyName"))}
              {field("orn", t("settings.orn"))}
              {field("address", t("settings.address"))}
              {field("hours", t("settings.hours"))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="co-sla">{t("settings.sla")}</Label>
              <Input id="co-sla" type="number" inputMode="numeric" min={1} max={120} className="w-32" value={slaMin} disabled={!isAdmin} onChange={(e) => setSlaMin(e.target.value)} aria-describedby="co-sla-hint" />
              <p id="co-sla-hint" className="text-xs text-muted-foreground">{t("settings.slaHint")}</p>
            </div>
            <div className="flex items-start gap-3">
              <Switch id="co-ai" checked={aiOn} disabled={!isAdmin} onCheckedChange={setAiOn} aria-describedby="co-ai-hint" />
              <div>
                <Label htmlFor="co-ai">{t("settings.aiEnabled")}</Label>
                <p id="co-ai-hint" className="text-xs text-muted-foreground">{t("settings.aiHint")}</p>
              </div>
            </div>
            {isAdmin && (
              <Button type="submit" disabled={busy}>
                {busy ? t("common.saving") : t("common.save")}
              </Button>
            )}
          </form>
        )}
      </div>
    </AppLayout>
  );
}
