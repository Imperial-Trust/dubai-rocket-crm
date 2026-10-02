import { Link, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  Inbox,
  Users,
  Handshake,
  CalendarCheck,
  Building2,
  FileText,
  MessageSquare,
  Settings,
  Link as LinkIcon,
  HelpCircle,
  ChevronLeft,
  ChevronRight,
  Shield,
  Crown,
  Sparkles,
  Mail,
  Megaphone,
  MessageSquareMore,
  PhoneCall,
} from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuth } from '@/hooks/useAuth';

const navigationItems = [
  { name: 'Dashboard', href: '/', icon: LayoutDashboard },
  { name: 'Fresh Leads', href: '/leads', icon: Inbox, badge: 3 },
  { name: 'Mailbox', href: '/mailbox', icon: Mail },
  { name: 'Campaigns', href: '/campaigns', icon: Megaphone },
  { name: 'AI Calling', href: '/ai-calling', icon: PhoneCall },
  { name: 'AI Hub', href: '/ai', icon: Sparkles },
  { name: 'Team', href: '/users', icon: Users },
  { name: 'Deals', href: '/deals', icon: Handshake },
  { name: 'Calendar', href: '/calendar', icon: CalendarCheck },
  { name: 'Properties', href: '/properties', icon: Building2 },
];

const resourceItems = [
  { name: 'WhatsApp Bulk', href: '/whatsapp-bulk', icon: MessageSquareMore },
  { name: 'Brochures', href: '/brochures', icon: FileText },
  { name: 'Quick Messages', href: '/messages', icon: MessageSquare },
];

const systemItems = [
  { name: 'Integrations', href: '/integrations', icon: LinkIcon },
  { name: 'Settings', href: '/settings', icon: Settings },
  { name: 'Documentation', href: '/docs', icon: HelpCircle },
];

const adminItems = [
  { name: 'User Management', href: '/admin/users', icon: Shield },
];

export function AppSidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const { isAdmin } = useAuth();

  const NavItem = ({ item }: { item: typeof navigationItems[0] }) => {
    const isActive = location.pathname === item.href;
    const Icon = item.icon;

    const content = (
      <Link
        to={item.href}
        className={cn(
          'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200',
          'hover:bg-sidebar-accent',
          isActive
            ? 'bg-sidebar-accent text-sidebar-primary'
            : 'text-sidebar-foreground/80 hover:text-sidebar-foreground'
        )}
      >
        <Icon className={cn('h-5 w-5 flex-shrink-0', isActive && 'text-sidebar-primary')} />
        {!collapsed && (
          <>
            <span className="flex-1">{item.name}</span>
            {'badge' in item && item.badge && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-sidebar-primary px-1.5 text-xs font-semibold text-sidebar-primary-foreground">
                {item.badge}
              </span>
            )}
          </>
        )}
      </Link>
    );

    if (collapsed) {
      return (
        <Tooltip delayDuration={0}>
          <TooltipTrigger asChild>{content}</TooltipTrigger>
          <TooltipContent side="right" className="flex items-center gap-2">
            {item.name}
            {'badge' in item && item.badge && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-semibold text-accent-foreground">
                {item.badge}
              </span>
            )}
          </TooltipContent>
        </Tooltip>
      );
    }

    return content;
  };

  return (
    <aside
      className={cn(
        'flex h-screen flex-col bg-sidebar border-r border-sidebar-border transition-all duration-300',
        collapsed ? 'w-[72px]' : 'w-64'
      )}
    >
      {/* Logo */}
      <div className="flex h-16 items-center justify-between border-b border-sidebar-border px-4">
        {!collapsed && (
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sidebar-primary">
              <Crown className="h-5 w-5 text-sidebar-primary-foreground" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-semibold text-sidebar-foreground">Imperial Trust</span>
              <span className="text-xs text-sidebar-foreground/60">CRM</span>
            </div>
          </div>
        )}
        {collapsed && (
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sidebar-primary mx-auto">
            <Crown className="h-5 w-5 text-sidebar-primary-foreground" />
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        <div className="space-y-1">
          {navigationItems.map((item) => (
            <NavItem key={item.name} item={item} />
          ))}
        </div>

        {!collapsed && (
          <div className="my-4 border-t border-sidebar-border" />
        )}
        {collapsed && <div className="my-4" />}

        <div className="space-y-1">
          {!collapsed && (
            <span className="px-3 text-xs font-semibold uppercase tracking-wider text-sidebar-foreground/50">
              Resources
            </span>
          )}
          {resourceItems.map((item) => (
            <NavItem key={item.name} item={item} />
          ))}
        </div>

        {!collapsed && (
          <div className="my-4 border-t border-sidebar-border" />
        )}
        {collapsed && <div className="my-4" />}

        <div className="space-y-1">
          {!collapsed && (
            <span className="px-3 text-xs font-semibold uppercase tracking-wider text-sidebar-foreground/50">
              System
            </span>
          )}
          {systemItems.map((item) => (
            <NavItem key={item.name} item={item} />
          ))}
        </div>

        {/* Admin Section - Only visible to admins */}
        {isAdmin && (
          <>
            {!collapsed && (
              <div className="my-4 border-t border-sidebar-border" />
            )}
            {collapsed && <div className="my-4" />}
            
            <div className="space-y-1">
              {!collapsed && (
                <span className="px-3 text-xs font-semibold uppercase tracking-wider text-destructive/70">
                  Admin
                </span>
              )}
              {adminItems.map((item) => (
                <NavItem key={item.name} item={item} />
              ))}
            </div>
          </>
        )}
      </nav>

      {/* Collapse Button */}
      <div className="border-t border-sidebar-border p-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setCollapsed(!collapsed)}
          className="w-full justify-center text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent"
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <>
              <ChevronLeft className="h-4 w-4 mr-2" />
              <span>Collapse</span>
            </>
          )}
        </Button>
      </div>
    </aside>
  );
}
