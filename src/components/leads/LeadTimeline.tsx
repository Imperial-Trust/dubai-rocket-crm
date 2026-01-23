import { cn } from '@/lib/utils';
import { Activity, ActivityType, CreatedByType } from '@/types/crm';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { formatDistanceToNow } from 'date-fns';
import {
  Phone,
  MessageCircle,
  Mail,
  Calendar,
  StickyNote,
  CheckSquare,
  Bot,
  FileText,
  Activity as ActivityIcon,
  ArrowRightLeft,
  User,
  Zap,
} from 'lucide-react';

interface LeadTimelineProps {
  activities: Activity[];
  className?: string;
}

const activityIcons: Record<ActivityType, React.ElementType> = {
  call: Phone,
  whatsapp: MessageCircle,
  email: Mail,
  meeting: Calendar,
  note: StickyNote,
  task: CheckSquare,
  system: Zap,
  file_sent: FileText,
  status_change: ArrowRightLeft,
};

const activityColors: Record<ActivityType, string> = {
  call: 'bg-success/10 text-success border-success/30',
  whatsapp: 'bg-accent/10 text-accent border-accent/30',
  email: 'bg-info/10 text-info border-info/30',
  meeting: 'bg-primary/10 text-primary border-primary/30',
  note: 'bg-warning/10 text-warning border-warning/30',
  task: 'bg-muted text-muted-foreground border-border',
  system: 'bg-muted text-muted-foreground border-border',
  file_sent: 'bg-accent/10 text-accent border-accent/30',
  status_change: 'bg-info/10 text-info border-info/30',
};

const creatorColors: Record<CreatedByType, string> = {
  Human: 'bg-primary/10 text-primary',
  AI: 'bg-accent/10 text-accent',
  System: 'bg-muted text-muted-foreground',
};

export function LeadTimeline({ activities, className }: LeadTimelineProps) {
  const sortedActivities = [...activities].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  return (
    <div className={cn('space-y-1', className)}>
      {sortedActivities.map((activity, index) => {
        const Icon = activityIcons[activity.type];
        const isLast = index === sortedActivities.length - 1;

        return (
          <div key={activity.id} className="relative">
            {/* Timeline connector */}
            {!isLast && (
              <div className="absolute left-5 top-12 w-0.5 h-full -translate-x-1/2 bg-border" />
            )}

            <div className="flex gap-4 p-3 rounded-lg hover:bg-muted/50 transition-colors group">
              {/* Icon */}
              <div
                className={cn(
                  'flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center border',
                  activityColors[activity.type]
                )}
              >
                {activity.created_by_type === 'AI' ? (
                  <Bot className="h-5 w-5" />
                ) : (
                  <Icon className="h-5 w-5" />
                )}
              </div>

              {/* Content */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="font-medium text-sm">{activity.title}</h4>
                  <Badge
                    variant="outline"
                    className={cn('text-[10px] px-1.5 py-0', creatorColors[activity.created_by_type])}
                  >
                    {activity.created_by_type === 'AI' && <Bot className="h-3 w-3 mr-1" />}
                    {activity.created_by_type === 'Human' && <User className="h-3 w-3 mr-1" />}
                    {activity.created_by_type === 'System' && <Zap className="h-3 w-3 mr-1" />}
                    {activity.created_by_type}
                  </Badge>
                  {activity.completed && (
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 bg-success/10 text-success border-success/30">
                      Completed
                    </Badge>
                  )}
                </div>

                {activity.body && (
                  <p className="text-sm text-muted-foreground mt-1 line-clamp-2 group-hover:line-clamp-none transition-all">
                    {activity.body}
                  </p>
                )}

                {/* Metadata */}
                {activity.metadata && Object.keys(activity.metadata).length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {activity.metadata.duration && (
                      <Badge variant="secondary" className="text-xs">
                        Duration: {String(activity.metadata.duration)}
                      </Badge>
                    )}
                    {activity.metadata.outcome && (
                      <Badge variant="secondary" className="text-xs">
                        {String(activity.metadata.outcome)}
                      </Badge>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-2 mt-2 text-xs text-muted-foreground">
                  <span>{formatDistanceToNow(new Date(activity.created_at), { addSuffix: true })}</span>
                  {activity.creator && (
                    <>
                      <span>•</span>
                      <div className="flex items-center gap-1">
                        <Avatar className="h-4 w-4">
                          <AvatarFallback className="text-[8px]">
                            {activity.creator.full_name.split(' ').map(n => n[0]).join('')}
                          </AvatarFallback>
                        </Avatar>
                        <span>{activity.creator.full_name}</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}

      {sortedActivities.length === 0 && (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <ActivityIcon className="h-12 w-12 text-muted-foreground/30 mb-3" />
          <p className="text-sm text-muted-foreground">No activity yet</p>
          <p className="text-xs text-muted-foreground mt-1">
            Start by making a call or sending a message
          </p>
        </div>
      )}
    </div>
  );
}