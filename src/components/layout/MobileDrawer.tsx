import { Link, useLocation, useNavigate } from "react-router-dom";
import { LogOut } from "lucide-react";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { useCriticalAlertCount } from "@/hooks/useSystemHealth";
import { useI18n } from "@/i18n";
import { visibleNavItems, isActive } from "./navigation";

/** "More" sheet on phones: the rest of the seven top-level items and sign-out. */
export function MobileDrawer({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { signOut, roles } = useAuth();
  const { t, tn } = useI18n();
  const criticalAlerts = useCriticalAlertCount();
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="pb-[max(env(safe-area-inset-bottom),16px)]">
        <DrawerHeader className="text-start">
          <DrawerTitle>{t("nav.more")}</DrawerTitle>
        </DrawerHeader>
        <ul className="px-3">
          {visibleNavItems(roles).map((item) => (
            <li key={item.key}>
              <Link
                to={item.href}
                onClick={() => onOpenChange(false)}
                aria-current={isActive(item, pathname) ? "page" : undefined}
                className={cn("flex min-h-12 items-center gap-3 rounded-lg px-3 text-base", isActive(item, pathname) && "bg-secondary font-medium")}
              >
                <item.icon className="h-5 w-5" aria-hidden="true" />
                {t(`nav.${item.key}`)}
                {item.key === "settings" && criticalAlerts > 0 && (
                  <span
                    className="num ms-auto flex h-5 min-w-[22px] items-center justify-center rounded-full bg-[#E5484D] px-1.5 text-2xs font-semibold text-white"
                    aria-label={tn("nav.criticalAlerts", criticalAlerts)}
                  >
                    {criticalAlerts > 99 ? "99+" : criticalAlerts}
                  </span>
                )}
              </Link>
            </li>
          ))}
          <li>
            <button
              type="button"
              className="flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-base text-destructive"
              onClick={async () => {
                onOpenChange(false);
                await signOut();
                navigate("/auth");
              }}
            >
              <LogOut className="h-5 w-5" aria-hidden="true" />
              {t("top.signOut")}
            </button>
          </li>
        </ul>
      </DrawerContent>
    </Drawer>
  );
}
