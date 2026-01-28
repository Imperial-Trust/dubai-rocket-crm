import { cn } from '@/lib/utils';
import { Lead } from '@/types/crm';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { ScrollArea } from '@/components/ui/scroll-area';
import { formatDistanceToNow } from 'date-fns';
import {
  User,
  Phone,
  Mail,
  Globe,
  Languages,
  Wallet,
  MapPin,
  Home,
  Target,
  Tag,
  Calendar,
  Link2,
  Bot,
  Pencil,
  FileText,
  ClipboardList,
} from 'lucide-react';

interface LeadDetailsCardProps {
  lead: Lead;
  className?: string;
  onEdit?: () => void;
}

// Component to parse and render formatted Meta lead notes
function FormattedNotes({ notes }: { notes: string }) {
  // Check if this is a Meta Lead Form submission (structured format)
  const isMetaFormNotes = notes.includes('META LEAD FORM SUBMISSION') || 
                          notes.includes('FORM RESPONSES');
  
  if (!isMetaFormNotes) {
    // Plain text notes - render as simple paragraph
    return (
      <div className="bg-muted/30 rounded-lg p-4 text-sm whitespace-pre-wrap">
        {notes}
      </div>
    );
  }

  // Parse the structured Meta form notes
  const lines = notes.split('\n');
  let formName = '';
  let formDate = '';
  const responses: { question: string; answer: string }[] = [];
  
  let inResponses = false;
  let currentQuestion = '';
  
  for (const line of lines) {
    const trimmed = line.trim();
    
    // Skip decorative lines
    if (trimmed.startsWith('━') || trimmed.startsWith('─') || trimmed === '') continue;
    
    // Extract form name
    if (trimmed.startsWith('Form:')) {
      formName = trimmed.replace('Form:', '').trim();
      continue;
    }
    
    // Extract date
    if (trimmed.startsWith('Date:')) {
      formDate = trimmed.replace('Date:', '').trim();
      continue;
    }
    
    // Check if we're in the responses section
    if (trimmed.includes('FORM RESPONSES')) {
      inResponses = true;
      continue;
    }
    
    // Skip headers
    if (trimmed.includes('META LEAD FORM')) continue;
    
    // Parse Q&A
    if (inResponses) {
      if (trimmed.startsWith('•')) {
        currentQuestion = trimmed.replace('•', '').trim();
      } else if (trimmed.startsWith('→') && currentQuestion) {
        const answer = trimmed.replace('→', '').trim();
        responses.push({ question: currentQuestion, answer });
        currentQuestion = '';
      }
    }
  }

  return (
    <div className="bg-card border border-border/50 rounded-xl overflow-hidden shadow-sm">
      {/* Header */}
      <div className="bg-gradient-to-r from-primary/10 to-primary/5 px-4 py-3 border-b border-border/50">
        <div className="flex items-center gap-2 text-primary mb-1">
          <FileText className="h-4 w-4" />
          <span className="text-sm font-semibold uppercase tracking-wide">Meta Lead Form</span>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 text-xs text-muted-foreground">
          {formName && <span className="font-medium text-foreground/80">{formName}</span>}
          {formDate && <span>{formDate}</span>}
        </div>
      </div>
      
      {/* Responses */}
      <ScrollArea className="h-[280px]" type="always">
        <div className="p-4">
          <div className="flex items-center gap-2 text-muted-foreground mb-3">
            <ClipboardList className="h-4 w-4" />
            <span className="text-xs font-medium uppercase tracking-wider">Form Responses</span>
          </div>
          
          <div className="space-y-3">
            {responses.map((response, index) => (
              <div 
                key={index} 
                className="bg-muted/40 rounded-lg p-3 transition-colors hover:bg-muted/60"
              >
                <p className="text-xs font-medium text-muted-foreground mb-1">
                  {response.question}
                </p>
                <p className="text-sm font-medium text-foreground">
                  {response.answer}
                </p>
              </div>
            ))}
          </div>
          
          {responses.length === 0 && (
            <p className="text-sm text-muted-foreground italic">No form responses available</p>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}

export function LeadDetailsCard({ lead, className, onEdit }: LeadDetailsCardProps) {
  const formatBudget = (min?: number, max?: number) => {
    if (!min && !max) return 'Not specified';
    const format = (n: number) => {
      if (n >= 1000000) return `AED ${(n / 1000000).toFixed(1)}M`;
      if (n >= 1000) return `AED ${(n / 1000).toFixed(0)}K`;
      return `AED ${n}`;
    };
    if (min && max) return `${format(min)} - ${format(max)}`;
    if (min) return `${format(min)}+`;
    return `Up to ${format(max!)}`;
  };

  const DetailRow = ({ icon: Icon, label, value, badge }: { 
    icon: React.ElementType; 
    label: string; 
    value?: string | null; 
    badge?: boolean;
  }) => (
    <div className="flex items-start gap-3 py-2">
      <Icon className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        {badge && value ? (
          <Badge variant="outline" className="mt-0.5">{value}</Badge>
        ) : (
          <p className="text-sm font-medium truncate">{value || 'Not specified'}</p>
        )}
      </div>
    </div>
  );

  return (
    <div className={cn('space-y-6', className)}>
      {/* Profile Header */}
      <div className="flex items-start gap-4">
        <Avatar className="h-16 w-16">
          <AvatarFallback className="text-xl bg-primary/10 text-primary">
            {lead.full_name.split(' ').map(n => n[0]).join('')}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-xl font-semibold truncate">{lead.full_name}</h2>
            {onEdit && (
              <Button variant="ghost" size="icon" className="h-8 w-8 flex-shrink-0" onClick={onEdit}>
                <Pencil className="h-4 w-4" />
              </Button>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Created {formatDistanceToNow(new Date(lead.created_at), { addSuffix: true })}
          </p>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <Badge variant="outline" className="text-xs">
              {lead.source}
            </Badge>
            {lead.ai_state !== 'Idle' && lead.ai_state !== 'Disabled' && (
              <Badge variant="outline" className="text-xs bg-accent/10 text-accent border-accent/30">
                <Bot className="h-3 w-3 mr-1" />
                {lead.ai_state}
              </Badge>
            )}
          </div>
        </div>
      </div>

      {/* Contact Info */}
      <div className="space-y-1 border-t pt-4">
        <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-3">
          Contact Information
        </h3>
        <DetailRow icon={Phone} label="Phone" value={lead.phone} />
        <DetailRow icon={Mail} label="Email" value={lead.email} />
        <DetailRow icon={Globe} label="Nationality" value={lead.nationality} />
        <DetailRow icon={Languages} label="Language" value={lead.language} />
      </div>

      {/* Requirements */}
      <div className="space-y-1 border-t pt-4">
        <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-3">
          Requirements
        </h3>
        <DetailRow icon={Wallet} label="Budget" value={formatBudget(lead.budget_min, lead.budget_max)} />
        <DetailRow icon={Target} label="Purpose" value={lead.purpose === 'investment' ? 'Investment' : 'End User'} badge />
        <DetailRow icon={MapPin} label="Preferred Area" value={lead.preferred_area} />
        <DetailRow icon={Home} label="Unit Type" value={lead.preferred_unit_type} />
      </div>

      {/* Tags */}
      {lead.tags && lead.tags.length > 0 && (
        <div className="space-y-2 border-t pt-4">
          <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-2">
            <Tag className="h-4 w-4" />
            Tags
          </h3>
          <div className="flex flex-wrap gap-1">
            {lead.tags.map((tag) => (
              <Badge key={tag} variant="secondary" className="text-xs">
                {tag}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* Notes */}
      {lead.lead_notes && (
        <div className="space-y-3 border-t pt-4">
          <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
            Notes
          </h3>
          <FormattedNotes notes={lead.lead_notes} />
        </div>
      )}

      {/* Source Details */}
      {(lead.source_campaign || lead.utm_source) && (
        <div className="space-y-1 border-t pt-4">
          <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-3">
            Source Details
          </h3>
          {lead.source_campaign && (
            <DetailRow icon={Target} label="Campaign" value={lead.source_campaign} />
          )}
          {lead.utm_source && (
            <DetailRow icon={Link2} label="UTM Source" value={lead.utm_source} />
          )}
        </div>
      )}

      {/* Agent Assignment */}
      {lead.assigned_user && (
        <div className="space-y-2 border-t pt-4">
          <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
            Assigned Agent
          </h3>
          <div className="flex items-center gap-3 p-3 bg-muted/50 rounded-lg">
            <Avatar className="h-8 w-8">
              <AvatarFallback className="text-xs">
                {lead.assigned_user.full_name.split(' ').map(n => n[0]).join('')}
              </AvatarFallback>
            </Avatar>
            <div>
              <p className="text-sm font-medium">{lead.assigned_user.full_name}</p>
              <p className="text-xs text-muted-foreground capitalize">{lead.assigned_user.role}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}