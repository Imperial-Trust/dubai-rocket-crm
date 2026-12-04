import { ReactNode, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { useI18n } from "@/i18n";
import { AppSidebar } from "./AppSidebar";
import { AppHeader } from "./AppHeader";
import { MobileHeader } from "./MobileHeader";
import { MobileTabBar } from "./MobileTabBar";
import { MobileDrawer } from "./MobileDrawer";

interface AppLayoutProps {
  children: ReactNode;
  pageTitle?: string;
  /** Full-bleed pages (Inbox, lead profile) manage their own padding and scrolling. */
  bleed?: boolean;
}

function OfflineBanner() {
  const { t } = useI18n();
  const [offline, setOffline] = useState(typeof navigator !== "undefined" && !navigator.onLine);
  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  if (!offline) return null;
  return (
    <div role="status" className="bg-warning-bg px-4 py-2 text-sm text-warning">
      {t("common.offline")}
    </div>
  );
}

export function AppLayout({ children, pageTitle, bleed }: AppLayoutProps) {
  const isMobile = useIsMobile();
  const { t } = useI18n();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const skip = (
    <a href="#main" className="sr-only z-50 rounded-md bg-card px-3 py-2 focus:not-sr-only focus:absolute focus:start-2 focus:top-2">
      {t("app.skip")}
    </a>
  );

  if (isMobile) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        {skip}
        <MobileHeader title={pageTitle} />
        <OfflineBanner />
        <main id="main" className={cn("relative flex-1 pb-[88px]", !bleed && "p-4")}>
          {children}
        </main>
        <MobileTabBar onMore={() => setDrawerOpen(true)} />
        <MobileDrawer open={drawerOpen} onOpenChange={setDrawerOpen} />
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {skip}
      <AppSidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <AppHeader />
        <OfflineBanner />
        {/* relative: absolutely positioned helpers (such as Radix Select's hidden native select) stay inside the scroller instead of stretching the page. */}
        <main id="main" className={cn("relative min-h-0 flex-1 overflow-y-auto", !bleed && "p-6")}>
          {children}
        </main>
      </div>
    </div>
  );
}
