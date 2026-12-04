import { useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { CommandSearch } from "./CommandSearch";
import { LanguageToggle, NotificationsMenu } from "./AppHeader";

export function MobileHeader({ title }: { title?: string }) {
  const { t } = useI18n();
  const [searchOpen, setSearchOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-1 border-b bg-card px-3 pt-[env(safe-area-inset-top)]">
      <span className="min-w-0 flex-1 truncate text-lg font-semibold">{title ?? t("app.brand")}</span>
      <Button variant="ghost" size="icon" className="h-11 w-11" onClick={() => setSearchOpen(true)} aria-label={t("top.searchShort")}>
        <Search className="h-5 w-5" />
      </Button>
      <NotificationsMenu />
      <LanguageToggle className="h-9" />
      <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </header>
  );
}
