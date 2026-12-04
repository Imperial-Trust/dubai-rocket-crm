import { useState, useRef } from 'react';
import { cn } from '@/lib/utils';
import { getInitials } from '@/lib/format';
import { Activity, ActivityType, CreatedByType } from '@/types/crm';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { formatDistanceToNow, format } from 'date-fns';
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
  Star,
  Trash2,
  MoreHorizontal,
  Play,
  Square,
  Volume2,
} from 'lucide-react';

interface LeadTimelineProps {
  activities: Activity[];
  onDeleteActivity?: (activityId: string) => void;
  onHighlightActivity?: (activityId: string) => void;
  highlightedActivities?: string[];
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

export function LeadTimeline({ 
  activities, 
  onDeleteActivity,
  onHighlightActivity,
  highlightedActivities = [],
  className 
}: LeadTimelineProps) {
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [activityToDelete, setActivityToDelete] = useState<string | null>(null);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sortedActivities = [...activities].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  const handleDeleteClick = (activityId: string) => {
    setActivityToDelete(activityId);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = () => {
    if (activityToDelete && onDeleteActivity) {
      onDeleteActivity(activityToDelete);
    }
    setDeleteDialogOpen(false);
    setActivityToDelete(null);
  };

  const handlePlayRecording = (activityId: string, recordingUrl: string) => {
    if (playingAudioId === activityId) {
      // Stop playing
      audioRef.current?.pause();
      audioRef.current = null;
      setPlayingAudioId(null);
      return;
    }

    // Stop any current playback
    audioRef.current?.pause();

    const audio = new Audio(recordingUrl);
    audio.onended = () => {
      setPlayingAudioId(null);
      audioRef.current = null;
    };
    audio.onerror = () => {
      setPlayingAudioId(null);
      audioRef.current = null;
    };
    audio.play();
    audioRef.current = audio;
    setPlayingAudioId(activityId);
  };
  return (
    <>
      <div className={cn('space-y-1', className)}>
        {sortedActivities.map((activity, index) => {
          const Icon = activityIcons[activity.type] || ActivityIcon;
          const colorClass = activityColors[activity.type] || 'bg-muted text-muted-foreground border-border';
          const isLast = index === sortedActivities.length - 1;
          const isHighlighted = highlightedActivities.includes(activity.id);

          return (
            <div key={activity.id} className="relative">
              {/* Timeline connector */}
              {!isLast && (
                <div className="absolute left-5 top-12 w-0.5 h-full -translate-x-1/2 bg-border" />
              )}

              <div className={cn(
                'flex gap-4 p-3 rounded-lg hover:bg-muted/50 transition-colors group',
                isHighlighted && 'bg-warning/5 border border-warning/30 ring-2 ring-warning/20'
              )}>
                {/* Icon */}
                <div
                  className={cn(
                    'flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center border',
                    colorClass
                  )}
                >
                  {(activity.created_by_type || 'System') === 'AI' ? (
                    <Bot className="h-5 w-5" />
                  ) : (
                    <Icon className="h-5 w-5" />
                  )}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-medium text-sm">{activity.title}</h4>
                    {isHighlighted && (
                      <Badge className="text-[10px] px-1.5 py-0 bg-warning/10 text-warning border-warning/30">
                        <Star className="h-3 w-3 mr-1 fill-warning" />
                        Important
                      </Badge>
                    )}
                    <Badge
                      variant="outline"
                      className={cn('text-[10px] px-1.5 py-0', creatorColors[activity.created_by_type || 'System'])}
                    >
                      {(activity.created_by_type || 'System') === 'AI' && <Bot className="h-3 w-3 mr-1" />}
                      {(activity.created_by_type || 'System') === 'Human' && <User className="h-3 w-3 mr-1" />}
                      {(activity.created_by_type || 'System') === 'System' && <Zap className="h-3 w-3 mr-1" />}
                      {activity.created_by_type || 'System'}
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
                      {activity.metadata.scheduled_time && (
                        <Badge variant="secondary" className="text-xs bg-primary/10 text-primary">
                          <Calendar className="h-3 w-3 mr-1" />
                          {String(activity.metadata.scheduled_time)}
                        </Badge>
                      )}
                    </div>
                  )}

                  {/* Recording playback button */}
                  {activity.metadata?.recording_url && (
                    <div className="mt-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs gap-1.5"
                        onClick={() => handlePlayRecording(activity.id, String(activity.metadata!.recording_url))}
                      >
                        {playingAudioId === activity.id ? (
                          <>
                            <Square className="h-3 w-3 fill-current" />
                            Stop Recording
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3 fill-current" />
                            Play Recording
                          </>
                        )}
                        {activity.metadata?.recording_duration && (
                          <span className="text-muted-foreground ml-1">
                            ({(() => {
                              const s = Number(activity.metadata.recording_duration);
                              const m = Math.floor(s / 60);
                              const r = s % 60;
                              return m > 0 ? `${m}m ${r}s` : `${r}s`;
                            })()})
                          </span>
                        )}
                      </Button>
                    </div>
                  )}

                  <div className="flex items-center gap-2 mt-2 text-xs text-muted-foreground">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="cursor-help">
                          {format(new Date(activity.created_at), 'MMM d, yyyy • h:mm a')}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>
                        {formatDistanceToNow(new Date(activity.created_at), { addSuffix: true })}
                      </TooltipContent>
                    </Tooltip>
                    {activity.creator && (
                      <>
                        <span>•</span>
                        <div className="flex items-center gap-1">
                          <Avatar className="h-4 w-4">
                            <AvatarFallback className="text-[8px]">
                              {getInitials(activity.creator.full_name)}
                            </AvatarFallback>
                          </Avatar>
                          <span>{activity.creator.full_name}</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Action buttons - show on hover */}
                <div className="flex items-start gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  {onHighlightActivity && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className={cn(
                            'h-8 w-8',
                            isHighlighted && 'text-warning'
                          )}
                          onClick={() => onHighlightActivity(activity.id)}
                        >
                          <Star className={cn('h-4 w-4', isHighlighted && 'fill-warning')} />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>
                        {isHighlighted ? 'Remove highlight' : 'Highlight'}
                      </TooltipContent>
                    </Tooltip>
                  )}
                  {onDeleteActivity && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:text-destructive"
                          onClick={() => handleDeleteClick(activity.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Delete activity</TooltipContent>
                    </Tooltip>
                  )}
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

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Activity</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this activity? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
