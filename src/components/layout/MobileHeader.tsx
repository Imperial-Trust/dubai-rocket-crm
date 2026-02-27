import { Bell, Search, X } from 'lucide-react';
import { useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Crown } from 'lucide-react';
import { useInboxNotifications } from '@/hooks/useInboxNotifications';

interface MobileHeaderProps {
  title?: string;
}

export function MobileHeader({ title = 'Imperial Trust' }: MobileHeaderProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const navigate = useNavigate();
  const { unreadCount, notifications } = useInboxNotifications();

  if (searchOpen) {
    return (
      <header className="sticky top-0 z-40 flex h-14 items-center gap-2 bg-card px-3 border-b">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search leads, deals..."
            className="w-full pl-9 pr-3 h-10 bg-muted/50 border-0"
            autoFocus
          />
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setSearchOpen(false)}
          className="shrink-0"
        >
          <X className="h-5 w-5" />
        </Button>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-40 flex h-14 items-center justify-between bg-card px-3 border-b">
      {/* Logo/Title */}
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
          <Crown className="h-4 w-4 text-primary-foreground" />
        </div>
        <span className="font-semibold text-sm">{title}</span>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setSearchOpen(true)}
          className="h-9 w-9"
        >
          <Search className="h-5 w-5" />
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="relative h-9 w-9">
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel>Notifications</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {notifications.length === 0 ? (
              <DropdownMenuItem disabled className="py-3 text-sm text-muted-foreground">
                No new CRM notifications
              </DropdownMenuItem>
            ) : (
              notifications.map((notification) => (
                <DropdownMenuItem
                  key={notification.id}
                  onClick={() => navigate('/mailbox')}
                  className="flex cursor-pointer flex-col items-start gap-1 py-3"
                >
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="text-xs">Email</Badge>
                    <span className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(notification.createdAt), { addSuffix: true })}
                    </span>
                  </div>
                  <p className="text-sm">New email from "{notification.fromName}"</p>
                  <p className="line-clamp-1 text-xs text-muted-foreground">{notification.subject}</p>
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* User Avatar */}
        <Avatar className="h-8 w-8">
          <AvatarFallback className="bg-primary text-primary-foreground text-xs">
            IT
          </AvatarFallback>
        </Avatar>
      </div>
    </header>
  );
}

