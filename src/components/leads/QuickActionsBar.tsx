import { cn } from '@/lib/utils';
import { Lead } from '@/types/crm';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  Phone,
  MessageCircle,
  Mail,
  FileText,
  StickyNote,
  Calendar,
  CheckSquare,
  Upload,
  Briefcase,
  Copy,
  ExternalLink,
  Bot,
  Hand,
} from 'lucide-react';
import { toast } from 'sonner';

interface QuickActionsBarProps {
  lead: Lead;
  onCall: () => void;
  onAICall: () => void;
  onWhatsApp: () => void;
  onEmail: () => void;
  onSendBrochure: () => void;
  onAddNote: () => void;
  onScheduleMeeting: () => void;
  onAddTask: () => void;
  onUploadFile: () => void;
  onCreateDeal: () => void;
  onTakeOver: () => void;
  canWhatsApp?: boolean;
  className?: string;
}

export function QuickActionsBar({
  lead,
  onCall,
  onAICall,
  onWhatsApp,
  onEmail,
  onSendBrochure,
  onAddNote,
  onScheduleMeeting,
  onAddTask,
  onUploadFile,
  onCreateDeal,
  onTakeOver,
  canWhatsApp = true,
  className,
}: QuickActionsBarProps) {
  const copyPhone = () => {
    navigator.clipboard.writeText(lead.phone);
    toast.success('Phone number copied');
  };

  const copyEmail = () => {
    if (lead.email) {
      navigator.clipboard.writeText(lead.email);
      toast.success('Email copied');
    }
  };

  const openWhatsAppExternal = () => {
    const phone = lead.phone.replace(/[^0-9]/g, '');
    window.open(`https://wa.me/${phone}`, '_blank');
  };

  const isAIActive = lead.ai_state === 'AIEngaging' || lead.ai_state === 'TimerRunning';

  return (
    <div className={cn('space-y-4', className)}>
      {/* AI Takeover Banner */}
      {isAIActive && (
        <div className="flex items-center justify-between p-3 rounded-lg bg-accent/10 border border-accent/30">
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-accent animate-pulse" />
            <span className="text-sm font-medium text-accent">
              {lead.ai_state === 'AIEngaging' ? 'AI is engaging this lead' : 'AI timer running'}
            </span>
          </div>
          <Button size="sm" variant="default" onClick={onTakeOver} className="gap-2">
            <Hand className="h-4 w-4" />
            Take Over
          </Button>
        </div>
      )}

      {/* Primary Actions */}
      <div className="grid grid-cols-5 gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="default"
              className="flex flex-col items-center gap-1 h-auto py-3 bg-success hover:bg-success/90"
              onClick={onCall}
            >
              <Phone className="h-5 w-5" />
              <span className="text-xs">Call</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Click to call {lead.phone}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="default"
              className="flex flex-col items-center gap-1 h-auto py-3 bg-primary hover:bg-primary/90"
              onClick={onAICall}
            >
              <Bot className="h-5 w-5" />
              <span className="text-xs">AI Call</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Let AI call this lead</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="default"
              className="flex flex-col items-center gap-1 h-auto py-3 bg-accent hover:bg-accent/90"
              onClick={onWhatsApp}
              disabled={!canWhatsApp}
            >
              <MessageCircle className="h-5 w-5" />
              <span className="text-xs">WhatsApp</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>{canWhatsApp ? 'Send WhatsApp message' : 'Only the assigned sales manager can message this lead'}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="default"
              className="flex flex-col items-center gap-1 h-auto py-3 bg-info hover:bg-info/90"
              onClick={onEmail}
              disabled={!lead.email}
            >
              <Mail className="h-5 w-5" />
              <span className="text-xs">Email</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {lead.email ? `Send email to ${lead.email}` : 'No email address'}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="default"
              className="flex flex-col items-center gap-1 h-auto py-3 bg-primary hover:bg-primary/90"
              onClick={onSendBrochure}
            >
              <FileText className="h-5 w-5" />
              <span className="text-xs">Brochure</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Send brochure via WhatsApp</TooltipContent>
        </Tooltip>
      </div>

      {/* Secondary Actions */}
      <div className="grid grid-cols-5 gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="icon" className="h-10 w-full" onClick={onAddNote}>
              <StickyNote className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Add Note</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="icon" className="h-10 w-full" onClick={onScheduleMeeting}>
              <Calendar className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Schedule Meeting</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="icon" className="h-10 w-full" onClick={onAddTask}>
              <CheckSquare className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Add Task</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="icon" className="h-10 w-full" onClick={onUploadFile}>
              <Upload className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Upload File</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="icon" className="h-10 w-full" onClick={onCreateDeal}>
              <Briefcase className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Create Deal</TooltipContent>
        </Tooltip>
      </div>

      {/* Contact Quick Copy */}
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" className="flex-1 justify-start gap-2 text-muted-foreground" onClick={copyPhone}>
          <Copy className="h-3 w-3" />
          <span className="text-xs font-mono">{lead.phone}</span>
        </Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={openWhatsAppExternal}>
          <ExternalLink className="h-3 w-3" />
        </Button>
      </div>
      
      {lead.email && (
        <Button variant="ghost" size="sm" className="w-full justify-start gap-2 text-muted-foreground" onClick={copyEmail}>
          <Copy className="h-3 w-3" />
          <span className="text-xs">{lead.email}</span>
        </Button>
      )}
    </div>
  );
}