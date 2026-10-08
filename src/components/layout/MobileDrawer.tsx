import { Link, useLocation, useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import {
  Users,
  Building2,
  FileText,
  MessageSquare,
  Settings,
  Link as LinkIcon,
  HelpCircle,
  Shield,
  LogOut,
  X,
  Crown,
} from 'lucide-react';
import { PhoneCall, Megaphone, Sparkles, CalendarCheck, MessageSquareMore } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { useAuth } from '@/hooks/useAuth';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerClose,
} from '@/components/ui/drawer';

const menuItems = [
  { name: 'AI Calling', href: '/ai-calling', icon: PhoneCall },
  { name: 'Campaigns', href: '/campaigns', icon: Megaphone },
  { name: 'AI Hub', href: '/ai', icon: Sparkles },
  { name: 'Calendar', href: '/calendar', icon: CalendarCheck },
  { name: 'Team', href: '/users', icon: Users },
  { name: 'Properties', href: '/properties', icon: Building2 },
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

interface MobileDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MobileDrawer({ open, onOpenChange }: MobileDrawerProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, roles, isAdmin, signOut } = useAuth();

  const displayName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'User';
  const displayRole = roles[0] || 'agent';
  const initials = displayName.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2);

  const handleSignOut = async () => {
    await signOut();
    onOpenChange(false);
    navigate('/auth');
  };

  const NavItem = ({ item, variant = 'default' }: { item: typeof menuItems[0]; variant?: 'default' | 'admin' }) => {
    const isActive = location.pathname === item.href;
    const Icon = item.icon;

    return (
      <Link
        to={item.href}
        onClick={() => onOpenChange(false)}
        className={cn(
          'flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition-colors',
          'active:bg-muted',
          isActive
            ? 'bg-primary/10 text-primary'
            : 'text-foreground/80 hover:bg-muted',
          variant === 'admin' && 'text-destructive/80'
        )}
      >
        <Icon className={cn('h-5 w-5', isActive && 'text-primary')} />
        <span>{item.name}</span>
      </Link>
    );
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[85vh]">
        <DrawerHeader className="border-b pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary">
                <Crown className="h-5 w-5 text-primary-foreground" />
              </div>
              <div>
                <DrawerTitle className="text-left">Imperial Trust</DrawerTitle>
                <p className="text-xs text-muted-foreground">Menu</p>
              </div>
            </div>
            <DrawerClose asChild>
              <Button variant="ghost" size="icon">
                <X className="h-5 w-5" />
              </Button>
            </DrawerClose>
          </div>
        </DrawerHeader>

        <div className="overflow-y-auto px-4 py-4 space-y-6">
          {/* User Profile Card */}
          <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
            <Avatar className="h-12 w-12">
              <AvatarFallback className="bg-primary text-primary-foreground">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="font-medium truncate">{displayName}</p>
              <p className="text-sm text-muted-foreground capitalize">{displayRole}</p>
            </div>
          </div>

          {/* Menu Items */}
          <div className="space-y-1">
            <p className="px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
              Navigation
            </p>
            {menuItems.map((item) => (
              <NavItem key={item.name} item={item} />
            ))}
          </div>

          {/* System Items */}
          <div className="space-y-1">
            <p className="px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
              System
            </p>
            {systemItems.map((item) => (
              <NavItem key={item.name} item={item} />
            ))}
          </div>

          {/* Admin Items */}
          {isAdmin && (
            <div className="space-y-1">
              <p className="px-3 text-xs font-semibold uppercase tracking-wider text-destructive/70 mb-2">
                Admin
              </p>
              {adminItems.map((item) => (
                <NavItem key={item.name} item={item} variant="admin" />
              ))}
            </div>
          )}

          {/* Sign Out */}
          <div className="pt-2 border-t">
            <button
              onClick={handleSignOut}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium text-destructive active:bg-destructive/10"
            >
              <LogOut className="h-5 w-5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
