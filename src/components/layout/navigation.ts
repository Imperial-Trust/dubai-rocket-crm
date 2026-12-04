import { BarChart3, Building2, Handshake, Inbox, Megaphone, Settings, Users, type LucideIcon } from "lucide-react";
import { features } from "@/config/features";

export interface NavItem {
  key: "inbox" | "leads" | "deals" | "listings" | "campaigns" | "reports" | "settings";
  href: string;
  icon: LucideIcon;
  /** Other paths that belong to this item, so it shows as active there too. */
  match: string[];
  enabled: boolean;
}

/** The seven top-level items. Items whose data is not real yet are switched off in src/config/features.ts. */
export const NAV_ITEMS: NavItem[] = [
  { key: "inbox", href: "/inbox", icon: Inbox, match: ["/inbox", "/mailbox", "/calendar"], enabled: true },
  { key: "leads", href: "/leads", icon: Users, match: ["/leads"], enabled: true },
  { key: "deals", href: "/deals", icon: Handshake, match: ["/deals"], enabled: features.deals },
  { key: "listings", href: "/listings", icon: Building2, match: ["/listings"], enabled: features.listings },
  { key: "campaigns", href: "/campaigns", icon: Megaphone, match: ["/campaigns", "/ai-calling", "/whatsapp-bulk"], enabled: true },
  { key: "reports", href: "/reports", icon: BarChart3, match: ["/reports"], enabled: features.reports },
  { key: "settings", href: "/settings", icon: Settings, match: ["/settings", "/admin", "/integrations"], enabled: true },
];

export const isActive = (item: NavItem, pathname: string) =>
  item.match.some((m) => pathname === m || pathname.startsWith(`${m}/`));
