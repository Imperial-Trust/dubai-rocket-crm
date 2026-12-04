import { cn } from '@/lib/utils';
import { getInitials } from '@/lib/format';
import { Lead, LeadStatus } from '@/types/crm';
import { Phone, MessageCircle, Mail, FileText, Clock, ChevronRight, Bot, PhoneCall, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Checkbox } from '@/components/ui/checkbox';
import { useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { TransferLeadPopover } from './TransferLeadPopover';
import { useAuth } from '@/hooks/useAuth';

interface LeadsTableProps {
  leads: Lead[];
  onCall?: (lead: Lead) => void;
  onWhatsApp?: (lead: Lead) => void;
  onEmail?: (lead: Lead) => void;
  onSendBrochure?: (lead: Lead) => void;
  onTransfer?: (lead: Lead, agentId: string, agentName: string) => void;
  onAICall?: (lead: Lead) => void;
  onAIWhatsApp?: (lead: Lead) => void;
  className?: string;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onSelectionChange?: (selectedIds: Set<string>) => void;
}

const statusColors: Record<LeadStatus, string> = {
  New: 'bg-info/10 text-info border-info/20',
  Contacted: 'bg-accent/10 text-accent border-accent/20',
  Qualified: 'bg-success/10 text-success border-success/20',
  Meeting: 'bg-primary/10 text-primary border-primary/20',
  Negotiation: 'bg-warning/10 text-warning border-warning/20',
  Won: 'bg-success/10 text-success border-success/20',
  Lost: 'bg-destructive/10 text-destructive border-destructive/20',
  'Ready to call': 'bg-primary/10 text-primary border-primary/20',
  Called: 'bg-accent/10 text-accent border-accent/20',
};

function LeadTimer({ createdAt }: { createdAt: string }) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const created = new Date(createdAt).getTime();
    
    const updateElapsed = () => {
      const now = Date.now();
      setElapsed(Math.floor((now - created) / 1000));
    };

    updateElapsed();
    // Update every minute for leads older than 1 hour, every second for fresh leads
    const intervalMs = elapsed > 3600 ? 60000 : 1000;
    const interval = setInterval(updateElapsed, intervalMs);

    return () => clearInterval(interval);
  }, [createdAt, elapsed > 3600]);

  const totalMinutes = Math.floor(elapsed / 60);
  const hours = Math.floor(totalMinutes / 60);
  const days = Math.floor(hours / 24);
  const remainingHours = hours % 24;
  const remainingMinutes = totalMinutes % 60;

  const getTimerColor = () => {
    if (totalMinutes < 3) return 'text-success bg-success/10';
    if (totalMinutes < 10) return 'text-warning bg-warning/10';
    return 'text-destructive bg-destructive/10';
  };

  const formatTime = () => {
    // After 24 hours, show in days
    if (hours >= 24) {
      return days === 1 ? '1 day' : `${days} days`;
    }
    // Under 24 hours, show hours:minutes
    return `${hours}:${remainingMinutes.toString().padStart(2, '0')}`;
  };

  return (
    <div className={cn('flex items-center gap-1 px-2 py-1 rounded-md text-xs font-mono', getTimerColor())}>
      <Clock className="h-3 w-3" />
      {formatTime()}
    </div>
  );
}

export function LeadsTable({
  leads,
  onCall,
  onWhatsApp,
  onEmail,
  onSendBrochure,
  onTransfer,
  onAICall,
  onAIWhatsApp,
  className,
  selectable = false,
  selectedIds = new Set(),
  onSelectionChange,
}: LeadsTableProps) {
  const navigate = useNavigate();
  const { user, isAdmin, isManager } = useAuth();

  const allSelected = leads.length > 0 && leads.every(l => selectedIds.has(l.id));
  const someSelected = leads.some(l => selectedIds.has(l.id)) && !allSelected;

  const toggleAll = () => {
    if (!onSelectionChange) return;
    if (allSelected) {
      onSelectionChange(new Set());
    } else {
      onSelectionChange(new Set(leads.map(l => l.id)));
    }
  };

  const toggleOne = (leadId: string) => {
    if (!onSelectionChange) return;
    const next = new Set(selectedIds);
    if (next.has(leadId)) {
      next.delete(leadId);
    } else {
      next.add(leadId);
    }
    onSelectionChange(next);
  };

  const formatBudget = (min?: number, max?: number) => {
    if (!min && !max) return '-';
    const format = (n: number) => {
      if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
      if (n >= 1000) return `${(n / 1000).toFixed(0)}K`;
      return n.toString();
    };
    if (min && max) return `AED ${format(min)} - ${format(max)}`;
    if (min) return `AED ${format(min)}+`;
    return `Up to AED ${format(max!)}`;
  };

  return (
    <div className={cn('rounded-xl border bg-card overflow-hidden', className)}>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b bg-muted/30">
              {selectable && (
                <th className="py-3 px-4 w-10">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={toggleAll}
                    aria-label="Select all"
                    {...(someSelected ? { 'data-state': 'indeterminate' } : {})}
                  />
                </th>
              )}
              <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider py-3 px-4">
                Lead
              </th>
              <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider py-3 px-4">
                Actions
              </th>
              <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider py-3 px-4">
                Age
              </th>
              <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider py-3 px-4">
                Source
              </th>
              <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider py-3 px-4">
                Budget
              </th>
              <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider py-3 px-4">
                Status
              </th>
              <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider py-3 px-4">
                AI
              </th>
              <th className="text-left text-xs font-medium text-muted-foreground uppercase tracking-wider py-3 px-4">
                Agent
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {leads.map((lead) => (
              <tr
                key={lead.id}
                className="hover:bg-muted/30 transition-colors cursor-pointer group"
                onClick={() => navigate(`/leads/${lead.id}`)}
              >
                {selectable && (
                  <td className="py-3 px-4 w-10" onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={selectedIds.has(lead.id)}
                      onCheckedChange={() => toggleOne(lead.id)}
                      aria-label={`Select ${lead.full_name}`}
                    />
                  </td>
                )}
                <td className="py-3 px-4">
                  <div className="flex items-center gap-3">
                    <Avatar className="h-9 w-9">
                      <AvatarFallback className="bg-primary/10 text-primary text-sm">
                        {getInitials(lead.full_name)}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="font-medium text-sm">{lead.full_name}</p>
                      <p className="text-xs text-muted-foreground">{lead.phone}</p>
                    </div>
                  </div>
                </td>
                <td className="py-3 px-4">
                  <div className="flex items-center gap-1">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={(e) => { e.stopPropagation(); onCall?.(lead); }}
                        >
                          <Phone className="h-4 w-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Call</TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={(e) => { e.stopPropagation(); onWhatsApp?.(lead); }}
                          disabled={!(isAdmin || isManager || lead.assigned_to === user?.id)}
                        >
                          <MessageCircle className="h-4 w-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>WhatsApp</TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={(e) => { e.stopPropagation(); onEmail?.(lead); }}
                        >
                          <Mail className="h-4 w-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Email</TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={(e) => { e.stopPropagation(); onSendBrochure?.(lead); }}
                        >
                          <FileText className="h-4 w-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Send Brochure</TooltipContent>
                    </Tooltip>
                    {/* Transfer - Available to all users */}
                    {onTransfer && (
                      <TransferLeadPopover 
                        lead={lead} 
                        onTransfer={(agentId, agentName) => onTransfer(lead, agentId, agentName)} 
                      />
                    )}
                    <ChevronRight className="h-4 w-4 text-muted-foreground ml-1" />
                  </div>
                </td>
                <td className="py-3 px-4">
                  <LeadTimer createdAt={lead.created_at} />
                </td>
                <td className="py-3 px-4">
                  <Badge variant="outline" className="font-normal">
                    {lead.source}
                  </Badge>
                </td>
                <td className="py-3 px-4">
                  <span className="text-sm">{formatBudget(lead.budget_min, lead.budget_max)}</span>
                </td>
                <td className="py-3 px-4">
                  <Badge variant="outline" className={cn('font-normal', statusColors[lead.status])}>
                    {lead.status}
                  </Badge>
                </td>
                <td className="py-3 px-4">
                  <div className="flex items-center gap-1">
                    {/* AI Quick Actions */}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-accent hover:text-accent hover:bg-accent/10"
                          onClick={(e) => { e.stopPropagation(); onAICall?.(lead); }}
                          disabled={lead.do_not_call || lead.do_not_contact}
                        >
                          <PhoneCall className="h-3.5 w-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>AI Voice Call</TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-accent hover:text-accent hover:bg-accent/10"
                          onClick={(e) => { e.stopPropagation(); onAIWhatsApp?.(lead); }}
                          disabled={lead.do_not_contact || lead.whatsapp_opt_in === false}
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>AI WhatsApp</TooltipContent>
                    </Tooltip>
                    {/* AI State Indicator */}
                    <div className={cn(
                      'flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px]',
                      lead.ai_state === 'AIEngaging' && 'bg-accent/10 text-accent',
                      lead.ai_state === 'TimerRunning' && 'bg-info/10 text-info',
                      lead.ai_state === 'HumanTookOver' && 'bg-success/10 text-success',
                      (lead.ai_state === 'Idle' || lead.ai_state === 'Disabled') && 'bg-muted text-muted-foreground',
                    )}>
                      <Bot className="h-2.5 w-2.5" />
                      {lead.ai_state === 'AIEngaging' && 'Active'}
                      {lead.ai_state === 'TimerRunning' && 'Timer'}
                      {lead.ai_state === 'HumanTookOver' && 'Human'}
                      {(lead.ai_state === 'Idle' || lead.ai_state === 'Disabled') && 'Off'}
                    </div>
                  </div>
                </td>
                <td className="py-3 px-4">
                  {lead.assigned_user ? (
                    <div className="flex items-center gap-2">
                      <Avatar className="h-6 w-6">
                        <AvatarFallback className="text-[10px] bg-muted">
                          {getInitials(lead.assigned_user.full_name)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-sm text-muted-foreground">
                        {lead.assigned_user.full_name.split(' ')[0]}
                      </span>
                    </div>
                  ) : (
                    <span className="text-sm text-muted-foreground">Unassigned</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
