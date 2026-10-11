import { Link, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  Inbox,
  Mail,
  Handshake,
  Menu,
  PhoneCall,
} from 'lucide-react';

const navItems = [
  { name: 'Dashboard', href: '/', icon: LayoutDashboard },
  { name: 'Leads', href: '/leads', icon: Inbox, badge: 3 },
  { name: 'Mailbox', href: '/mailbox', icon: Mail },
  { name: 'Deals', href: '/deals', icon: Handshake },
  { name: 'AI Calls', href: '/ai-calling', icon: PhoneCall },
];

interface MobileNavProps {
  onMenuClick: () => void;
}

export function MobileNav({ onMenuClick }: MobileNavProps) {
  const location = useLocation();

  return (
    <nav className="sticky top-14 z-40 bg-sidebar border-b border-sidebar-border">
      <div className="flex items-center justify-around py-1.5">
        {navItems.map((item) => {
          const isActive = item.href === '/' ? location.pathname === '/' : location.pathname.startsWith(item.href);
          const Icon = item.icon;
          
          return (
            <Link
              key={item.name}
              to={item.href}
              className={cn(
                'flex flex-col items-center gap-1 px-2 py-2 rounded-lg transition-colors min-w-[56px]',
                isActive
                  ? 'text-sidebar-primary'
                  : 'text-sidebar-foreground/60 active:text-sidebar-foreground'
              )}
            >
              <div className="relative">
                <Icon className="h-5 w-5" />
                {item.badge && (
                  <span className="absolute -right-1.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                    {item.badge}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-medium">{item.name}</span>
            </Link>
          );
        })}
        
        {/* Menu button */}
        <button
          onClick={onMenuClick}
          className="flex flex-col items-center gap-1 px-2 py-2 rounded-lg text-sidebar-foreground/60 active:text-sidebar-foreground min-w-[56px]"
        >
          <Menu className="h-5 w-5" />
          <span className="text-[10px] font-medium">More</span>
        </button>
      </div>
    </nav>
  );
}
