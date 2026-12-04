import { Link, useLocation, useNavigate } from "react-router-dom";
import { CalendarDays, Inbox, Menu, Plus, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { useInboxCount } from "@/hooks/useInboxCount";
import { useCriticalAlertCount } from "@/hooks/useSystemHealth";
import { useI18n } from "@/i18n";

/** Bottom tab bar on phones: within thumb reach, 48px targets, safe-area padding. */
export function MobileTabBar({ onMore }: { onMore: () => void }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { t, tn } = useI18n();
  const count = useInboxCount();
  const criticalAlerts = useCriticalAlertCount();
  const tabs = [
    { href: "/inbox", label: t("nav.inbox"), icon: Inbox, match: ["/inbox", "/mailbox"], count },
    { href: "/leads", label: t("nav.leads"), icon: Users, match: ["/leads"], count: 0 },
    null,
    { href: "/calendar", label: t("nav.today"), icon: CalendarDays, match: ["/calendar"], count: 0 },
  ];
  const cls = "relative flex min-h-12 flex-col items-center justify-center gap-0.5 text-2xs text-muted-foreground";
  return (
    <nav
      aria-label={t("nav.main")}
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-card px-1 pt-1 pb-[max(env(safe-area-inset-bottom),6px)]"
    >
      {tabs.map((tab, i) =>
        tab ? (
          <Link
            key={tab.href}
            to={tab.href}
            aria-current={tab.match.some((m) => pathname.startsWith(m)) ? "page" : undefined}
            className={cn(cls, "aria-[current=page]:text-foreground")}
          >
            <tab.icon className="h-[22px] w-[22px]" aria-hidden="true" />
            {tab.label}
            {tab.count > 0 && (
              <span
                className="num absolute start-[calc(50%+4px)] top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#E5484D] px-1 text-[11px] font-semibold text-white"
                aria-label={tn("nav.unread", tab.count)}
              >
                {tab.count > 99 ? "99+" : tab.count}
              </span>
            )}
          </Link>
        ) : (
          <button
            key={`new-${i}`}
            type="button"
            onClick={() => navigate("/leads?new=1")}
            className="flex min-h-12 items-center justify-center"
            aria-label={t("top.createLead")}
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-primary text-primary-foreground">
              <Plus className="h-[22px] w-[22px]" aria-hidden="true" />
            </span>
          </button>
        ),
      )}
      <button type="button" onClick={onMore} className={cls}>
        <Menu className="h-[22px] w-[22px]" aria-hidden="true" />
        {t("nav.more")}
        {criticalAlerts > 0 && (
          <span
            className="absolute start-[calc(50%+6px)] top-1 h-2.5 w-2.5 rounded-full bg-[#E5484D]"
            role="img"
            aria-label={tn("nav.criticalAlerts", criticalAlerts)}
          />
        )}
      </button>
    </nav>
  );
}
