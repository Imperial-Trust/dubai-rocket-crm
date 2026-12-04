import { AppLayout } from "@/components/layout/AppLayout";
import { SettingsTabs } from "@/components/layout/SectionTabs";
import { useI18n } from "@/i18n";

export default function Help() {
  const { t } = useI18n();
  const shortcuts: [string, string][] = [
    ["Ctrl/⌘ + K", t("help.k")],
    ["J / K", t("help.jk")],
    ["Ctrl/⌘ + Enter", t("help.enter")],
  ];
  return (
    <AppLayout pageTitle={t("settings.help")}>
      <SettingsTabs />
      <div className="max-w-2xl space-y-6">
        <p className="text-sm text-text-2">{t("help.body")}</p>
        <section aria-labelledby="sc-h">
          <h2 id="sc-h" className="mb-2 text-base font-semibold">{t("help.shortcuts")}</h2>
          <dl className="divide-y rounded-xl border bg-card">
            {shortcuts.map(([k, v]) => (
              <div key={k} className="flex items-center gap-4 px-4 py-3 text-sm">
                <dt><kbd className="num rounded border border-b-2 bg-secondary px-1.5 py-0.5 text-xs">{k}</kbd></dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </AppLayout>
  );
}
