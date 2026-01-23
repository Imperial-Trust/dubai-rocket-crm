import { Bell, Search, X } from 'lucide-react';
import { useState } from 'react';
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

interface MobileHeaderProps {
  title?: string;
}

export function MobileHeader({ title = 'Imperial Trust' }: MobileHeaderProps) {
  const [searchOpen, setSearchOpen] = useState(false);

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

        {/* Notifications */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="relative h-9 w-9">
              <Bell className="h-5 w-5" />
              <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground">
                3
              </span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel>Notifications</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="flex flex-col items-start gap-1 py-3">
              <div className="flex items-center gap-2">
                <Badge variant="destructive" className="text-xs">SLA Alert</Badge>
                <span className="text-xs text-muted-foreground">2 min ago</span>
              </div>
              <p className="text-sm">Lead "James Richardson" not answered</p>
            </DropdownMenuItem>
            <DropdownMenuItem className="flex flex-col items-start gap-1 py-3">
              <div className="flex items-center gap-2">
                <Badge className="bg-accent text-accent-foreground text-xs">AI</Badge>
                <span className="text-xs text-muted-foreground">5 min ago</span>
              </div>
              <p className="text-sm">AI engaged with lead "Olga Petrova"</p>
            </DropdownMenuItem>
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
