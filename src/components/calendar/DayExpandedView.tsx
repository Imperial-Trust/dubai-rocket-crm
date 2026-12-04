import { format } from 'date-fns';
import { CalendarEvent } from '@/hooks/useCalendarEvents';
import { Callback } from '@/hooks/useCallbacks';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CalendarExportButton } from '@/components/calendar/CalendarExportButton';
import {
  Plus, Clock, Repeat, Link2, FileText, User, Phone, Trash2, Edit2, X, ChevronLeft,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useNavigate } from 'react-router-dom';
import { useRef, useEffect, useMemo } from 'react';
import { ScrollArea } from '@/components/ui/scroll-area';

interface DayExpandedViewProps {
  date: Date;
  events: CalendarEvent[];
  callbacks: Callback[];
  onClose: () => void;
  onAddEvent: () => void;
  onEditEvent: (event: CalendarEvent) => void;
  onDeleteEvent: (eventId: string) => void;
}

const REPEAT_LABELS: Record<string, string> = {
  never: '',
  daily: 'Daily',
  weekly: 'Weekly',
  biweekly: 'Every 2 Weeks',
  monthly: 'Monthly',
  yearly: 'Yearly',
};

const HOURS = Array.from({ length: 24 }, (_, i) => i); // 0-23

function formatHour(hour: number): string {
  if (hour === 0) return '12 AM';
  if (hour < 12) return `${hour} AM`;
  if (hour === 12) return '12 PM';
  return `${hour - 12} PM`;
}

function parseTimeToMinutes(time: string | null): number | null {
  if (!time) return null;
  const [h, m] = time.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function DayExpandedView({
  date, events, callbacks, onClose, onAddEvent, onEditEvent, onDeleteEvent,
}: DayExpandedViewProps) {
  const navigate = useNavigate();
  const scrollRef = useRef<HTMLDivElement>(null);
  const HOUR_HEIGHT = 64; // px per hour row

  // Place events on the timeline with overlap detection
  const timelineEvents = useMemo(() => {
    type TimelineItem = {
      type: 'event' | 'callback';
      startMin: number;
      endMin: number;
      event?: CalendarEvent;
      callback?: Callback;
      col: number;
      totalCols: number;
    };

    const items: Omit<TimelineItem, 'col' | 'totalCols'>[] = [];

    events.forEach(event => {
      const start = parseTimeToMinutes(event.event_time);
      if (start === null) return;
      const end = parseTimeToMinutes(event.end_time) ?? start + 60;
      items.push({ type: 'event', startMin: start, endMin: Math.max(end, start + 30), event });
    });

    callbacks.forEach(callback => {
      const d = new Date(callback.callback_time);
      const start = d.getHours() * 60 + d.getMinutes();
      items.push({ type: 'callback', startMin: start, endMin: start + 30, callback });
    });

    items.sort((a, b) => a.startMin - b.startMin);

    // Assign columns for overlapping items
    const placed: TimelineItem[] = [];
    const groups: TimelineItem[][] = [];
    let currentGroup: TimelineItem[] = [];
    let groupEnd = -1;

    for (const item of items) {
      if (currentGroup.length === 0 || item.startMin < groupEnd) {
        currentGroup.push({ ...item, col: 0, totalCols: 1 });
        groupEnd = Math.max(groupEnd, item.endMin);
      } else {
        groups.push(currentGroup);
        currentGroup = [{ ...item, col: 0, totalCols: 1 }];
        groupEnd = item.endMin;
      }
    }
    if (currentGroup.length > 0) groups.push(currentGroup);

    for (const group of groups) {
      // Assign columns greedily
      const colEnds: number[] = [];
      for (const item of group) {
        let col = 0;
        while (col < colEnds.length && colEnds[col] > item.startMin) col++;
        item.col = col;
        if (col >= colEnds.length) colEnds.push(item.endMin);
        else colEnds[col] = item.endMin;
      }
      const totalCols = colEnds.length;
      for (const item of group) {
        item.totalCols = totalCols;
        placed.push(item);
      }
    }

    return placed;
  }, [events, callbacks]);

  // Scroll to current hour or first event on mount
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    const scrollToHour = isToday ? Math.max(0, now.getHours() - 1) : timelineEvents.length > 0 ? Math.floor(timelineEvents[0].startMin / 60) - 1 : 7;
    el.scrollTop = Math.max(0, scrollToHour) * HOUR_HEIGHT;
  }, [date, timelineEvents]);

  // Current time indicator
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  return (
    <div className="border rounded-xl bg-card shadow-lg flex flex-col animate-in fade-in slide-in-from-top-2 duration-200 overflow-hidden" style={{ minHeight: '70vh' }}>
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b bg-card sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <Button aria-label="Back to month" size="icon" variant="ghost" className="h-8 w-8" onClick={onClose}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div>
            <h3 className="text-lg font-bold">{format(date, 'EEEE, MMMM d')}</h3>
            <p className="text-xs text-muted-foreground">
              {events.length} event{events.length !== 1 ? 's' : ''} · {callbacks.length} callback{callbacks.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={onAddEvent}>
            <Plus className="h-4 w-4 me-1" /> Add Event
          </Button>
          <Button aria-label="Close day view" size="icon" variant="ghost" className="h-8 w-8" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* All-day / no-time items */}
      {events.filter(e => !e.event_time).length > 0 && (
        <div className="px-5 py-2 border-b bg-muted/30">
          <p className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider mb-1">All Day</p>
          <div className="flex flex-wrap gap-1.5">
            {events.filter(e => !e.event_time).map(event => (
              <Badge key={event.id} variant="secondary" className="cursor-pointer" onClick={() => onEditEvent(event)}>
                {event.title}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* Timeline */}
      <div className="flex-1 overflow-auto" ref={scrollRef}>
        <div className="relative" style={{ height: HOURS.length * HOUR_HEIGHT }}>
          {/* Hour rows */}
          {HOURS.map(hour => (
            <div
              key={hour}
              className="absolute start-0 end-0 flex border-b border-border/40"
              style={{ top: hour * HOUR_HEIGHT, height: HOUR_HEIGHT }}
            >
              <div className="w-16 shrink-0 pe-2 text-end">
                <span className="text-[11px] text-muted-foreground font-medium relative -top-2">
                  {formatHour(hour)}
                </span>
              </div>
              <div className="flex-1 border-l border-border/40" />
            </div>
          ))}

          {/* Current time indicator */}
          {isToday && (
            <div
              className="absolute start-16 end-0 z-20 pointer-events-none flex items-center"
              style={{ top: (currentMinutes / 60) * HOUR_HEIGHT }}
            >
              <div className="w-2.5 h-2.5 rounded-full bg-destructive -ms-[5px] shrink-0" />
              <div className="flex-1 h-[2px] bg-destructive" />
            </div>
          )}

          {/* Events container - positioned to the right of the time labels */}
          <div className="absolute top-0 bottom-0 start-16 end-0">
            {timelineEvents.map((item, idx) => {
              const top = (item.startMin / 60) * HOUR_HEIGHT;
              const height = Math.max(((item.endMin - item.startMin) / 60) * HOUR_HEIGHT, 28);
              const widthPct = 100 / item.totalCols;
              const leftPct = item.col * widthPct;
              const isCompact = item.totalCols > 1;

              if (item.type === 'event' && item.event) {
                const event = item.event;
                return (
                  <div
                    key={`ev-${event.id}-${idx}`}
                    className="absolute z-10 group cursor-pointer"
                    style={{
                      top,
                      height: Math.max(height, 32),
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      paddingRight: 4,
                    }}
                  >
                    <div className={cn(
                      'h-full rounded-lg border-s-4 border-primary bg-primary/10 hover:bg-primary/15 transition-colors px-2 py-1 overflow-hidden flex flex-col',
                    )}>
                      <div className="flex items-center justify-between gap-1 min-w-0">
                        <span className={cn("font-semibold truncate", isCompact ? "text-xs" : "text-sm")}>{event.title}</span>
                        {!isCompact && (
                          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                            <CalendarExportButton
                              event={{
                                title: event.title,
                                description: event.notes || '',
                                startDate: new Date(`${event.event_date}T${event.event_time}`),
                                endDate: event.end_time ? new Date(`${event.event_date}T${event.end_time}`) : undefined,
                              }}
                              size="icon"
                              variant="ghost"
                            />
                            <Button aria-label="Edit event" size="icon" variant="ghost" className="h-6 w-6" onClick={(e) => { e.stopPropagation(); onEditEvent(event); }}>
                              <Edit2 className="h-3 w-3" />
                            </Button>
                            <Button aria-label="Delete event" size="icon" variant="ghost" className="h-6 w-6 text-destructive" onClick={(e) => { e.stopPropagation(); onDeleteEvent(event.id); }}>
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {event.event_time?.slice(0, 5)}
                        {event.end_time && !isCompact && ` – ${event.end_time.slice(0, 5)}`}
                      </span>
                      {!isCompact && height > 48 && event.notes && (
                        <p className="text-[11px] text-muted-foreground mt-1 flex items-start gap-1 line-clamp-2">
                          <FileText className="h-3 w-3 mt-0.5 shrink-0" />
                          {event.notes}
                        </p>
                      )}
                    </div>
                  </div>
                );
              }

              if (item.type === 'callback' && item.callback) {
                const callback = item.callback;
                return (
                  <div
                    key={`cb-${callback.id}-${idx}`}
                    className="absolute z-10 cursor-pointer"
                    style={{
                      top,
                      height: Math.max(height, 28),
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      paddingRight: 4,
                    }}
                    onClick={() => navigate(`/leads/${callback.lead_id}`)}
                  >
                    <div className={cn(
                      'h-full rounded-lg border-s-4 px-2 py-1 overflow-hidden hover:opacity-90 transition-opacity',
                      callback.lead?.temperature === 'Hot' && 'border-destructive bg-destructive/10',
                      callback.lead?.temperature === 'Warm' && 'border-warning bg-warning/10',
                      callback.lead?.temperature === 'Cold' && 'border-info bg-info/10',
                      !callback.lead?.temperature && 'border-muted-foreground bg-muted/50',
                    )}>
                      <div className="flex items-center gap-1">
                        <User className="h-3 w-3 text-muted-foreground shrink-0" />
                        <span className={cn("font-medium truncate", isCompact ? "text-xs" : "text-sm")}>{callback.lead?.full_name || 'Callback'}</span>
                      </div>
                      {!isCompact && (
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <Phone className="h-3 w-3" />
                          {callback.lead?.phone || 'No phone'}
                          {callback.notes && <span className="truncate">· {callback.notes}</span>}
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              return null;
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
