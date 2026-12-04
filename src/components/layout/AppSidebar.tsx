import { Link, useLocation } from "react-router-dom";
import { ChevronsLeft, ChevronsRight, Crown } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/useAuth";
import { useInboxCount } from "@/hooks/useInboxCount";
import { useCriticalAlertCount } from "@/hooks/useSystemHealth";
import { useI18n } from "@/i18n";
import { getInitials } from "@/lib/format";
import { NAV_ITEMS, isActive } from "./navigation";

const STORAGE_KEY = "crm.rail-collapsed";

function readCollapsed() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v !== null) return v === "1";
  } catch {
    /* ignore */
  }
  return typeof window !== "undefined" && window.innerWidth < 1024;
}

export function AppSidebar() {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const { pathname } = useLocation();
  const { user, roles } = useAuth();
  const { t, tn, formatNumber } = useI18n();
  const inboxCount = useInboxCount();
  const criticalAlerts = useCriticalAlertCount();
  const name = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "";
  const role = roles.includes("admin") ? "admin" : roles.includes("manager") ? "manager" : "agent";

  const toggle = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(STORAGE_KEY, c ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !c;
    });
  };

  return (
    <nav
      aria-label={t("nav.main")}
      className={cn(
        "flex h-screen shrink-0 flex-col bg-sidebar px-2.5 py-3 text-sidebar-foreground transition-[width] duration-base",
        collapsed ? "w-16" : "w-[232px]",
      )}
    >
      <Link to="/inbox" className={cn("mb-4 flex items-center gap-2.5 rounded-lg px-1.5 py-1", collapsed && "justify-center")}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gold text-gold-foreground" aria-hidden="true">
          <Crown className="h-[18px] w-[18px]" />
        </span>
        {!collapsed && (
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-white">{t("app.brand")}</span>
            <span className="block text-xs text-sidebar-muted">CRM</span>
          </span>
        )}
      </Link>

      <ul className="flex flex-col gap-0.5">
        {NAV_ITEMS.filter((i) => i.enabled).map((item) => {
          const active = isActive(item, pathname);
          const Icon = item.icon;
          const count = item.key === "inbox" ? inboxCount : item.key === "settings" ? criticalAlerts : 0;
          const countLabel = item.key === "settings" ? tn("nav.criticalAlerts", count) : tn("nav.unread", count);
          const link = (
            <Link
              to={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex h-10 items-center gap-3 rounded-lg px-2.5 text-sm font-medium transition-colors duration-fast",
                active
                  ? "bg-sidebar-accent text-white before:absolute before:inset-y-2 before:start-0 before:w-[3px] before:rounded-full before:bg-sidebar-foreground"
                  : "text-sidebar-foreground hover:bg-white/5",
                collapsed && "justify-center px-0",
              )}
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              {collapsed ? (
                <span className="sr-only">{t(`nav.${item.key}`)}</span>
              ) : (
                <span className="flex-1 truncate">{t(`nav.${item.key}`)}</span>
              )}
              {count > 0 &&
                (collapsed ? (
                  <span className="absolute end-2 top-2 h-2 w-2 rounded-full bg-[#E5484D]" aria-label={countLabel} />
                ) : (
                  <span
                    className="num flex h-5 min-w-[22px] items-center justify-center rounded-full bg-[#E5484D] px-1.5 text-2xs font-semibold text-white"
                    aria-label={countLabel}
                  >
                    {count > 99 ? "99+" : formatNumber(count)}
                  </span>
                ))}
            </Link>
          );
          return (
            <li key={item.key}>
              {collapsed ? (
                <Tooltip delayDuration={0}>
                  <TooltipTrigger asChild>{link}</TooltipTrigger>
                  <TooltipContent side="right">{t(`nav.${item.key}`)}</TooltipContent>
                </Tooltip>
              ) : (
                link
              )}
            </li>
          );
        })}
      </ul>

      <div className="flex-1" />

      <button
        type="button"
        onClick={toggle}
        className={cn(
          "mb-2 flex h-9 items-center gap-3 rounded-lg px-2.5 text-sm text-sidebar-muted hover:bg-white/5 hover:text-sidebar-foreground",
          collapsed && "justify-center px-0",
        )}
        aria-label={collapsed ? t("nav.expand") : t("nav.collapse")}
      >
        {collapsed ? <ChevronsRight className="h-4 w-4 rtl:-scale-x-100" /> : <ChevronsLeft className="h-4 w-4 rtl:-scale-x-100" />}
        {!collapsed && <span>{t("nav.collapse")}</span>}
      </button>

      <Link
        to="/settings"
        className={cn("flex items-center gap-2.5 border-t border-white/10 px-1.5 pt-3", collapsed && "justify-center px-0")}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E9E1CF] text-xs font-semibold text-[#5A430B]" aria-hidden="true">
          {getInitials(name)}
        </span>
        {!collapsed && (
          <span className="min-w-0">
            <span className="block truncate text-sm">{name}</span>
            <span className="block text-xs text-sidebar-muted">{t(`role.${role}`)}</span>
          </span>
        )}
      </Link>
    </nav>
  );
}
