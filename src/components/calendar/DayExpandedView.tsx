import { format } from 'date-fns';
import { CalendarEvent } from '@/hooks/useCalendarEvents';
import { Callback } from '@/hooks/useCallbacks';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CalendarExportButton } from '@/components/calendar/CalendarExportButton';
import {
  Plus, Clock, Repeat, Link2, FileText, User, Phone, Trash2, Edit2, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useNavigate } from 'react-router-dom';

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

export function DayExpandedView({
  date, events, callbacks, onClose, onAddEvent, onEditEvent, onDeleteEvent,
}: DayExpandedViewProps) {
  const navigate = useNavigate();

  return (
    <div className="border rounded-xl bg-card shadow-lg p-5 space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-bold">{format(date, 'EEEE, MMMM d, yyyy')}</h3>
          <p className="text-xs text-muted-foreground">
            {events.length} event{events.length !== 1 ? 's' : ''} · {callbacks.length} callback{callbacks.length !== 1 ? 's' : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={onAddEvent}>
            <Plus className="h-4 w-4 mr-1" /> Add Event
          </Button>
          <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Events */}
      {events.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">Events</h4>
          {events.map(event => (
            <div
              key={event.id}
              className="group flex items-start gap-3 p-3 rounded-lg border bg-primary/5 hover:bg-primary/10 transition-colors"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm">{event.title}</span>
                  {event.repeat_type !== 'never' && (
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                      <Repeat className="h-2.5 w-2.5 mr-0.5" />
                      {REPEAT_LABELS[event.repeat_type]}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {event.event_time?.slice(0, 5)}
                    {event.end_time && ` – ${event.end_time.slice(0, 5)}`}
                  </span>
                  {event.url && (
                    <a
                      href={event.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 text-primary hover:underline"
                      onClick={e => e.stopPropagation()}
                    >
                      <Link2 className="h-3 w-3" /> Link
                    </a>
                  )}
                </div>
                {event.notes && (
                  <p className="text-xs text-muted-foreground mt-1.5 flex items-start gap-1">
                    <FileText className="h-3 w-3 mt-0.5 shrink-0" />
                    <span className="line-clamp-2">{event.notes}</span>
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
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
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => onEditEvent(event)}>
                  <Edit2 className="h-3.5 w-3.5" />
                </Button>
                <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => onDeleteEvent(event.id)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Callbacks */}
      {callbacks.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">Callbacks</h4>
          {callbacks.map(callback => (
            <div
              key={callback.id}
              className="flex items-center gap-3 p-3 rounded-lg border hover:bg-muted/50 cursor-pointer transition-colors"
              onClick={() => navigate(`/leads/${callback.lead_id}`)}
            >
              <div className={cn(
                'w-2 h-2 rounded-full shrink-0',
                callback.lead?.temperature === 'Hot' && 'bg-destructive',
                callback.lead?.temperature === 'Warm' && 'bg-warning',
                callback.lead?.temperature === 'Cold' && 'bg-info',
                !callback.lead?.temperature && 'bg-primary',
              )} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <User className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="font-medium text-sm">{callback.lead?.full_name || 'Unknown'}</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                  <Phone className="h-3 w-3" />
                  {callback.lead?.phone || 'No phone'}
                  {callback.notes && <span>· {callback.notes}</span>}
                </div>
              </div>
              <CalendarExportButton
                event={{
                  title: `Callback: ${callback.lead?.full_name || 'Lead'}`,
                  description: callback.notes || '',
                  startDate: new Date(callback.callback_time),
                }}
                size="icon"
                variant="ghost"
              />
            </div>
          ))}
        </div>
      )}

      {events.length === 0 && callbacks.length === 0 && (
        <div className="text-center py-8">
          <p className="text-sm text-muted-foreground mb-3">Nothing scheduled for this day</p>
          <Button variant="outline" size="sm" onClick={onAddEvent}>
            <Plus className="h-4 w-4 mr-1" /> Add an Event
          </Button>
        </div>
      )}
    </div>
  );
}
