import { cn } from '@/lib/utils';
import { AlertTriangle, Clock, Bot, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Alert {
  id: string;
  type: 'sla' | 'overdue' | 'ai' | 'success';
  title: string;
  description: string;
  timestamp: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface AlertsPanelProps {
  alerts: Alert[];
  className?: string;
}

const alertStyles = {
  sla: {
    icon: Clock,
    bgColor: 'bg-destructive/10',
    iconColor: 'text-destructive',
    borderColor: 'border-l-destructive',
  },
  overdue: {
    icon: AlertTriangle,
    bgColor: 'bg-warning/10',
    iconColor: 'text-warning',
    borderColor: 'border-l-warning',
  },
  ai: {
    icon: Bot,
    bgColor: 'bg-accent/10',
    iconColor: 'text-accent',
    borderColor: 'border-l-accent',
  },
  success: {
    icon: CheckCircle2,
    bgColor: 'bg-success/10',
    iconColor: 'text-success',
    borderColor: 'border-l-success',
  },
};

export function AlertsPanel({ alerts, className }: AlertsPanelProps) {
  if (alerts.length === 0) {
    return (
      <div className={cn('rounded-xl border bg-card p-6', className)}>
        <h3 className="text-lg font-semibold mb-4">Alerts</h3>
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <CheckCircle2 className="h-12 w-12 text-success mb-3" />
          <p className="text-sm text-muted-foreground">No alerts at this time</p>
        </div>
      </div>
    );
  }

  return (
    <div className={cn('rounded-xl border bg-card p-6', className)}>
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold">Alerts</h3>
        <span className="text-sm text-muted-foreground">{alerts.length} active</span>
      </div>
      <div className="space-y-3">
        {alerts.map((alert) => {
          const style = alertStyles[alert.type];
          const Icon = style.icon;
          
          return (
            <div
              key={alert.id}
              className={cn(
                'flex items-start gap-3 rounded-lg border-l-4 p-4 transition-colors',
                style.bgColor,
                style.borderColor
              )}
            >
              <Icon className={cn('h-5 w-5 mt-0.5 flex-shrink-0', style.iconColor)} />
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">{alert.title}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{alert.description}</p>
                  </div>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {alert.timestamp}
                  </span>
                </div>
                {alert.actionLabel && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-2 h-7 px-2 text-xs"
                    onClick={alert.onAction}
                  >
                    {alert.actionLabel}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
