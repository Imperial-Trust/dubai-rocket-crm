import { cn } from '@/lib/utils';
import { LeadStatus, LeadTemperature, CallOutcome } from '@/types/crm';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import {
  Phone,
  PhoneOff,
  PhoneMissed,
  Clock,
  AlertCircle,
  Voicemail,
  ChevronDown,
  Flame,
  Snowflake,
  Thermometer,
  CheckCircle2,
  XCircle,
  UserCheck,
  Calendar,
  Handshake,
  Trophy,
  Ban,
} from 'lucide-react';

interface LeadStatusSelectorProps {
  currentStatus: LeadStatus;
  currentTemperature?: LeadTemperature;
  onStatusChange: (status: LeadStatus) => void;
  onTemperatureChange: (temp: LeadTemperature) => void;
  onCallOutcome: (outcome: CallOutcome, notes?: string) => void;
  className?: string;
}

const statusConfig: Record<LeadStatus, { icon: React.ElementType; color: string; bgColor: string }> = {
  New: { icon: AlertCircle, color: 'text-info', bgColor: 'bg-info/10 hover:bg-info/20 border-info/30' },
  Contacted: { icon: UserCheck, color: 'text-accent', bgColor: 'bg-accent/10 hover:bg-accent/20 border-accent/30' },
  Qualified: { icon: CheckCircle2, color: 'text-success', bgColor: 'bg-success/10 hover:bg-success/20 border-success/30' },
  Meeting: { icon: Calendar, color: 'text-primary', bgColor: 'bg-primary/10 hover:bg-primary/20 border-primary/30' },
  Negotiation: { icon: Handshake, color: 'text-warning', bgColor: 'bg-warning/10 hover:bg-warning/20 border-warning/30' },
  Won: { icon: Trophy, color: 'text-success', bgColor: 'bg-success/10 hover:bg-success/20 border-success/30' },
  Lost: { icon: Ban, color: 'text-destructive', bgColor: 'bg-destructive/10 hover:bg-destructive/20 border-destructive/30' },
  'Ready to call': { icon: Phone, color: 'text-primary', bgColor: 'bg-primary/10 hover:bg-primary/20 border-primary/30' },
  Called: { icon: PhoneOff, color: 'text-accent', bgColor: 'bg-accent/10 hover:bg-accent/20 border-accent/30' },
};

const temperatureConfig: Record<LeadTemperature, { icon: React.ElementType; color: string; label: string }> = {
  Cold: { icon: Snowflake, color: 'text-info', label: 'Cold' },
  Warm: { icon: Thermometer, color: 'text-warning', label: 'Warm' },
  Hot: { icon: Flame, color: 'text-destructive', label: 'Hot 🔥' },
};

const callOutcomes: { outcome: CallOutcome; icon: React.ElementType; label: string; color: string }[] = [
  { outcome: 'Answered', icon: Phone, label: 'Answered', color: 'text-success' },
  { outcome: 'No Answer', icon: PhoneMissed, label: 'No Answer', color: 'text-warning' },
  { outcome: 'Busy', icon: PhoneOff, label: 'Busy', color: 'text-muted-foreground' },
  { outcome: 'Call Back', icon: Clock, label: 'Call Back', color: 'text-info' },
  { outcome: 'Wrong Number', icon: XCircle, label: 'Wrong Number', color: 'text-destructive' },
  { outcome: 'Voicemail', icon: Voicemail, label: 'Voicemail', color: 'text-accent' },
];

export function LeadStatusSelector({
  currentStatus,
  currentTemperature,
  onStatusChange,
  onTemperatureChange,
  onCallOutcome,
  className,
}: LeadStatusSelectorProps) {
  const StatusIcon = statusConfig[currentStatus].icon;

  return (
    <div className={cn('space-y-4', className)}>
      {/* Quick Call Outcome Buttons */}
      <div className="space-y-2">
        <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
          Log Call Outcome
        </h4>
        <div className="grid grid-cols-3 gap-2">
          {callOutcomes.map(({ outcome, icon: Icon, label, color }) => (
            <Button
              key={outcome}
              variant="outline"
              size="sm"
              className={cn(
                'flex flex-col items-center gap-1 h-auto py-3 transition-all',
                'hover:scale-105 hover:shadow-md'
              )}
              onClick={() => onCallOutcome(outcome)}
            >
              <Icon className={cn('h-4 w-4', color)} />
              <span className="text-xs">{label}</span>
            </Button>
          ))}
        </div>
      </div>

      {/* Temperature Quick Select */}
      <div className="space-y-2">
        <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
          Lead Temperature
        </h4>
        <div className="flex gap-2">
          {(Object.entries(temperatureConfig) as [LeadTemperature, typeof temperatureConfig.Cold][]).map(
            ([temp, config]) => {
              const Icon = config.icon;
              const isActive = currentTemperature === temp;
              return (
                <Button
                  key={temp}
                  variant={isActive ? 'default' : 'outline'}
                  size="sm"
                  className={cn(
                    'flex-1 gap-2 transition-all',
                    isActive && 'ring-2 ring-offset-2 ring-offset-background',
                    isActive && temp === 'Hot' && 'bg-destructive hover:bg-destructive/90 ring-destructive',
                    isActive && temp === 'Warm' && 'bg-warning hover:bg-warning/90 ring-warning text-warning-foreground',
                    isActive && temp === 'Cold' && 'bg-info hover:bg-info/90 ring-info'
                  )}
                  onClick={() => onTemperatureChange(temp)}
                >
                  <Icon className="h-4 w-4" />
                  {config.label}
                </Button>
              );
            }
          )}
        </div>
      </div>

      {/* Status Pipeline Selector */}
      <div className="space-y-2">
        <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
          Pipeline Stage
        </h4>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              className={cn(
                'w-full justify-between border-2 h-12',
                statusConfig[currentStatus].bgColor
              )}
            >
              <div className="flex items-center gap-2">
                <StatusIcon className={cn('h-5 w-5', statusConfig[currentStatus].color)} />
                <span className="font-medium">{currentStatus}</span>
              </div>
              <ChevronDown className="h-4 w-4 opacity-50" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuLabel>Change Stage</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {(Object.entries(statusConfig) as [LeadStatus, typeof statusConfig.New][]).map(
              ([status, config]) => {
                const Icon = config.icon;
                const isActive = status === currentStatus;
                return (
                  <DropdownMenuItem
                    key={status}
                    onClick={() => onStatusChange(status)}
                    className={cn(
                      'flex items-center gap-2 cursor-pointer',
                      isActive && 'bg-muted'
                    )}
                  >
                    <Icon className={cn('h-4 w-4', config.color)} />
                    <span>{status}</span>
                    {isActive && <CheckCircle2 className="h-4 w-4 ml-auto text-success" />}
                  </DropdownMenuItem>
                );
              }
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Visual Pipeline Progress */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          {(['New', 'Contacted', 'Qualified', 'Meeting', 'Negotiation'] as LeadStatus[]).map((stage, index) => {
            const isActive = stage === currentStatus;
            const isPast = ['New', 'Contacted', 'Qualified', 'Meeting', 'Negotiation', 'Won', 'Lost']
              .indexOf(currentStatus) > index;
            const Icon = statusConfig[stage].icon;
            
            return (
              <div key={stage} className="flex items-center">
                <button
                  onClick={() => onStatusChange(stage)}
                  className={cn(
                    'w-8 h-8 rounded-full flex items-center justify-center transition-all',
                    'hover:scale-110',
                    isActive && statusConfig[stage].bgColor,
                    isActive && 'ring-2 ring-offset-2 ring-offset-background ring-primary',
                    isPast && !isActive && 'bg-success/20',
                    !isPast && !isActive && 'bg-muted'
                  )}
                >
                  <Icon className={cn(
                    'h-4 w-4',
                    isActive && statusConfig[stage].color,
                    isPast && !isActive && 'text-success',
                    !isPast && !isActive && 'text-muted-foreground'
                  )} />
                </button>
                {index < 4 && (
                  <div className={cn(
                    'w-6 h-0.5 mx-1',
                    isPast ? 'bg-success' : 'bg-muted'
                  )} />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Automated AI call queue */}
      <Button
        variant="outline"
        size="sm"
        className={cn(
          'w-full border-primary/30 hover:bg-primary/10',
          currentStatus === 'Ready to call' && 'bg-primary/20 border-primary'
        )}
        onClick={() => onStatusChange('Ready to call')}
      >
        <Phone className="h-4 w-4 mr-2 text-primary" />
        {currentStatus === 'Ready to call' ? 'Queued for AI call' : currentStatus === 'Called' ? 'AI called · Queue again' : 'Mark Ready to call'}
      </Button>

      {/* Won/Lost Quick Actions */}
      <div className="flex gap-2 pt-2">
        <Button
          variant="outline"
          size="sm"
          className={cn(
            'flex-1 border-success/30 hover:bg-success/10',
            currentStatus === 'Won' && 'bg-success/20 border-success'
          )}
          onClick={() => onStatusChange('Won')}
        >
          <Trophy className="h-4 w-4 mr-2 text-success" />
          Mark Won
        </Button>
        <Button
          variant="outline"
          size="sm"
          className={cn(
            'flex-1 border-destructive/30 hover:bg-destructive/10',
            currentStatus === 'Lost' && 'bg-destructive/20 border-destructive'
          )}
          onClick={() => onStatusChange('Lost')}
        >
          <Ban className="h-4 w-4 mr-2 text-destructive" />
          Mark Lost
        </Button>
      </div>
    </div>
  );
}