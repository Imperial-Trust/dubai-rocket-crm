import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import { SettingsTabs } from "@/components/layout/SectionTabs";
import { ErrorState, LoadingRows } from "@/components/crm/States";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useUserNotifications } from "@/hooks/useCrmTables";
import { useI18n } from "@/i18n";

const KEYS = [
  ["new_lead", "settings.nNewLead"],
  ["reply", "settings.nReply"],
  ["overdue", "settings.nOverdue"],
  ["daily_digest", "settings.nDigest"],
] as const;

const DEFAULTS: Record<string, boolean> = { new_lead: true, reply: true, overdue: true, daily_digest: false };

/** Each user's notification choices, stored in user_settings. */
export default function Notifications() {
  const { t } = useI18n();
  const prefs = useUserNotifications();
  const [value, setValue] = useState<Record<string, boolean>>(DEFAULTS);
  useEffect(() => prefs.data && setValue({ ...DEFAULTS, ...prefs.data }), [prefs.data]);

  return (
    <AppLayout pageTitle={t("settings.notifications")}>
      <SettingsTabs />
      <div className="max-w-2xl">
        {prefs.isLoading ? (
          <LoadingRows rows={4} />
        ) : prefs.error ? (
          <ErrorState error={prefs.error} onRetry={() => void prefs.refetch()} />
        ) : (
          <form
            className="space-y-4 rounded-xl border bg-card p-5"
            onSubmit={(e) => {
              e.preventDefault();
              prefs.save
                .mutateAsync(value)
                .then(() => toast.success(t("common.saved")))
                .catch((err: Error) => toast.error(err.message));
            }}
          >
            <p className="text-sm text-muted-foreground">{t("settings.notifHint")}</p>
            {KEYS.map(([k, label]) => (
              <div key={k} className="flex items-center gap-3">
                <Switch id={`n-${k}`} checked={!!value[k]} onCheckedChange={(v) => setValue({ ...value, [k]: v })} />
                <Label htmlFor={`n-${k}`}>{t(label)}</Label>
              </div>
            ))}
            <Button type="submit" disabled={prefs.save.isPending}>
              {prefs.save.isPending ? t("common.saving") : t("common.save")}
            </Button>
          </form>
        )}
      </div>
    </AppLayout>
  );
}
