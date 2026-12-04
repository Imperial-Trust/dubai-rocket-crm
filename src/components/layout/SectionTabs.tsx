import { NavLink } from "react-router-dom";
import { Activity, Bell, Building2, FileText, PhoneCall, HelpCircle, Link as LinkIcon, Mail, MessageCircle, Phone, User, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { useCriticalAlertCount } from "@/hooks/useSystemHealth";
import { useI18n } from "@/i18n";

const tabCls = ({ isActive }: { isActive: boolean }) =>
  cn(
    "-mb-px inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium",
    isActive ? "border-primary text-foreground" : "border-transparent text-text-2 hover:text-foreground",
  );

/** Campaigns hub: email, WhatsApp and AI calls as tabs of one section. */
export function CampaignsTabs() {
  const { t } = useI18n();
  return (
    <div className="mb-5">
      <h1 className="mb-2 text-xl font-semibold">{t("nav.campaigns")}</h1>
      <nav aria-label={t("nav.campaigns")} className="flex gap-1 overflow-x-auto border-b">
        <NavLink to="/campaigns/email" className={tabCls}>
          <Mail className="h-4 w-4" aria-hidden="true" />
          {t("campaigns.email")}
        </NavLink>
        <NavLink to="/campaigns/whatsapp" className={tabCls}>
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          {t("campaigns.whatsapp")}
        </NavLink>
        <NavLink to="/campaigns/calls" className={tabCls}>
          <Phone className="h-4 w-4" aria-hidden="true" />
          {t("campaigns.calls")}
        </NavLink>
      </nav>
    </div>
  );
}

/** Settings sections. Team and Integrations are for admins. */
export function SettingsTabs() {
  const { t, tn } = useI18n();
  const { isAdmin, isManager } = useAuth();
  const criticalAlerts = useCriticalAlertCount();
  const items: { to: string; label: string; icon: typeof User; end?: boolean; alert?: boolean }[] = [
    { to: "/settings", label: t("settings.general"), icon: User, end: true },
    { to: "/settings/notifications", label: t("settings.notifications"), icon: Bell },
    { to: "/settings/templates", label: t("settings.templates"), icon: FileText },
    ...(isAdmin || isManager
      ? [
          { to: "/settings/calling-policy", label: t("settings.callingPolicy"), icon: PhoneCall },
          { to: "/settings/system-health", label: t("settings.systemHealth"), icon: Activity, alert: criticalAlerts > 0 },
        ]
      : []),
    ...(isAdmin
      ? [
          { to: "/settings/company", label: t("settings.company"), icon: Building2 },
          { to: "/settings/team", label: t("settings.team"), icon: Users },
          { to: "/settings/integrations", label: t("settings.integrations"), icon: LinkIcon },
        ]
      : []),
    { to: "/settings/help", label: t("settings.help"), icon: HelpCircle },
  ];
  return (
    <div className="mb-5">
      <h1 className="mb-2 text-xl font-semibold">{t("nav.settings")}</h1>
      <nav aria-label={t("nav.settings")} className="flex gap-1 overflow-x-auto border-b">
        {items.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.end} className={tabCls}>
            <i.icon className="h-4 w-4" aria-hidden="true" />
            {i.label}
            {i.alert && (
              <span className="h-2 w-2 rounded-full bg-[#E5484D]" role="img" aria-label={tn("nav.criticalAlerts", criticalAlerts)} />
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

