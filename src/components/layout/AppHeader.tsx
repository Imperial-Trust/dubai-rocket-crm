import { useEffect, useState } from "react";
import { Bell, CalendarPlus, LogOut, Plus, Search, User, UserPlus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/useAuth";
import { useInboxNotifications } from "@/hooks/useInboxNotifications";
import { useI18n } from "@/i18n";
import { CommandSearch } from "./CommandSearch";

export function LanguageToggle({ className }: { className?: string }) {
  const { lang, setLang, t } = useI18n();
  return (
    <Button
      variant="secondary"
      size="sm"
      className={className}
      onClick={() => setLang(lang === "ar" ? "en" : "ar")}
      aria-label={lang === "ar" ? t("top.switchToEnglish") : t("top.switchToArabic")}
      lang={lang === "ar" ? "en" : "ar"}
    >
      {lang === "ar" ? "EN" : "ع"}
    </Button>
  );
}

export function NotificationsMenu() {
  const { t, formatRelative } = useI18n();
  const navigate = useNavigate();
  const { unreadCount, notifications } = useInboxNotifications();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`${t("top.notifications")}${unreadCount ? ` (${unreadCount})` : ""}`}>
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && <span className="absolute end-2 top-2 h-2 w-2 rounded-full bg-[#E5484D]" aria-hidden="true" />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel>{t("top.notifications")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {notifications.length === 0 ? (
          <DropdownMenuItem disabled className="py-3 text-sm">{t("top.noNotifications")}</DropdownMenuItem>
        ) : (
          notifications.map((n) => (
            <DropdownMenuItem key={n.id} onClick={() => navigate("/inbox?tab=replies")} className="flex cursor-pointer flex-col items-start gap-0.5 py-2.5">
              <span className="text-sm">{t("top.newEmailFrom", undefined, { name: n.fromName })}</span>
              <span className="line-clamp-1 text-xs text-muted-foreground">{n.subject}</span>
              <span className="text-xs text-muted-foreground">{formatRelative(n.createdAt)}</span>
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Opens global search with ⌘K or Ctrl+K from anywhere. */
export function useSearchShortcut(setOpen: (o: boolean) => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);
}

export function AppHeader() {
  const { signOut } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  useSearchShortcut(setSearchOpen);
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b bg-card px-6">
      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        className="flex h-9 w-full max-w-[560px] items-center gap-2 rounded-lg border bg-secondary px-3 text-sm text-muted-foreground hover:border-input"
      >
        <Search className="h-4 w-4" aria-hidden="true" />
        <span className="flex-1 truncate text-start">{t("top.search")}</span>
        <kbd className="rounded border border-b-2 bg-card px-1.5 text-2xs text-text-2">{isMac ? "⌘K" : "Ctrl K"}</kbd>
      </button>
      <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />

      <div className="ms-auto flex items-center gap-2">
        <LanguageToggle />
        <NotificationsMenu />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("top.new")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onClick={() => navigate("/leads?new=1")}>
              <UserPlus className="me-2 h-4 w-4" aria-hidden="true" />
              {t("top.newLead")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => navigate("/calendar?new=1")}>
              <CalendarPlus className="me-2 h-4 w-4" aria-hidden="true" />
              {t("top.newTask")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t("top.account")}>
              <User className="h-5 w-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={() => navigate("/settings")}>{t("top.profile")}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={async () => {
                await signOut();
                navigate("/auth");
              }}
            >
              <LogOut className="me-2 h-4 w-4" aria-hidden="true" />
              {t("top.signOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
