import { cn } from '@/lib/utils';
import { Lead } from '@/types/crm';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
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
} from 'lucide-react';

interface LeadDetailsCardProps {
  lead: Lead;
  className?: string;
  onEdit?: () => void;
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
        <div className="space-y-2 border-t pt-4">
          <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
            Notes
          </h3>
          <p className="text-sm bg-muted/50 p-3 rounded-lg">{lead.lead_notes}</p>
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