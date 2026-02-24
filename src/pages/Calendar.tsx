import { useState, useMemo } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import {
  ChevronLeft, ChevronRight, CalendarDays, Plus, Clock, Repeat,
} from 'lucide-react';
import {
  format, startOfMonth, endOfMonth, startOfWeek, endOfWeek,
  addDays, addMonths, subMonths, isSameMonth, isSameDay, isToday, isBefore, addWeeks,
} from 'date-fns';
import { cn } from '@/lib/utils';
import { useCalendarCallbacks, Callback } from '@/hooks/useCallbacks';
import { useCalendarEvents, CalendarEvent } from '@/hooks/useCalendarEvents';
import { AddEventDialog } from '@/components/calendar/AddEventDialog';
import { DayExpandedView } from '@/components/calendar/DayExpandedView';

const Calendar = () => {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [expandedDate, setExpandedDate] = useState<Date | null>(null);
  const [addEventOpen, setAddEventOpen] = useState(false);
  const [editEvent, setEditEvent] = useState<CalendarEvent | null>(null);

  const { callbacks, loading: callbacksLoading } = useCalendarCallbacks();
  const { events, loading: eventsLoading, createEvent, updateEvent, deleteEvent } = useCalendarEvents();
  const loading = callbacksLoading || eventsLoading;

  // Expand recurring events into occurrences for the current month view
  const expandedEvents = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const viewStart = startOfWeek(monthStart);
    const viewEnd = endOfWeek(monthEnd);
    const result: (CalendarEvent & { _occurrenceDate: string })[] = [];

    events.forEach(event => {
      const baseDate = new Date(event.event_date + 'T00:00:00');
      if (event.repeat_type === 'never') {
        result.push({ ...event, _occurrenceDate: event.event_date });
        return;
      }
      // Generate occurrences within the view range
      let d = new Date(baseDate);
      const maxIterations = 400;
      let iter = 0;
      while (d <= viewEnd && iter < maxIterations) {
        if (d >= viewStart && d <= viewEnd) {
          result.push({ ...event, _occurrenceDate: format(d, 'yyyy-MM-dd') });
        }
        iter++;
        switch (event.repeat_type) {
          case 'daily': d = addDays(d, 1); break;
          case 'weekly': d = addWeeks(d, 1); break;
          case 'biweekly': d = addWeeks(d, 2); break;
          case 'monthly': d = new Date(d.getFullYear(), d.getMonth() + 1, d.getDate()); break;
          case 'yearly': d = new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()); break;
          default: iter = maxIterations;
        }
      }
    });

    return result;
  }, [events, currentMonth]);

  const getCallbacksForDate = (date: Date): Callback[] =>
    callbacks.filter(c => isSameDay(new Date(c.callback_time), date));

  const getEventsForDate = (date: Date): (CalendarEvent & { _occurrenceDate: string })[] =>
    expandedEvents.filter(e => isSameDay(new Date(e._occurrenceDate + 'T00:00:00'), date));

  const calendarDays = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(currentMonth);
    const startDate = startOfWeek(monthStart);
    const endDate = endOfWeek(monthEnd);
    const days: Date[] = [];
    let day = startDate;
    while (day <= endDate) {
      days.push(day);
      day = addDays(day, 1);
    }
    return days;
  }, [currentMonth]);

  const nextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));
  const prevMonth = () => setCurrentMonth(subMonths(currentMonth, 1));
  const goToToday = () => { setCurrentMonth(new Date()); setSelectedDate(new Date()); };

  const handleDayClick = (day: Date) => {
    if (expandedDate && isSameDay(day, expandedDate)) {
      setExpandedDate(null);
    } else {
      setExpandedDate(day);
    }
    setSelectedDate(day);
  };

  const handleAddEventForDate = (date?: Date) => {
    setEditEvent(null);
    setSelectedDate(date || expandedDate || new Date());
    setAddEventOpen(true);
  };

  const handleEditEvent = (event: CalendarEvent) => {
    setEditEvent(event);
    setAddEventOpen(true);
  };

  const handleSaveEvent = async (input: Parameters<typeof createEvent>[0]) => {
    if (editEvent) {
      await updateEvent(editEvent.id, input);
    } else {
      await createEvent(input);
    }
    setEditEvent(null);
  };

  // Upcoming events (next 7 days from today)
  const upcomingItems = useMemo(() => {
    const today = new Date();
    const items: { type: 'event' | 'callback'; date: Date; title: string; time: string; repeat?: string }[] = [];

    expandedEvents
      .filter(e => {
        const d = new Date(e._occurrenceDate + 'T00:00:00');
        return d >= today && d <= addDays(today, 7);
      })
      .forEach(e => items.push({
        type: 'event',
        date: new Date(e._occurrenceDate + 'T' + e.event_time),
        title: e.title,
        time: e.event_time?.slice(0, 5),
        repeat: e.repeat_type !== 'never' ? e.repeat_type : undefined,
      }));

    callbacks
      .filter(c => {
        const d = new Date(c.callback_time);
        return d >= today && d <= addDays(today, 7);
      })
      .forEach(c => items.push({
        type: 'callback',
        date: new Date(c.callback_time),
        title: `Callback: ${c.lead?.full_name || 'Lead'}`,
        time: format(new Date(c.callback_time), 'HH:mm'),
      }));

    return items.sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, 10);
  }, [expandedEvents, callbacks]);

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <CalendarDays className="h-6 w-6" />
              Calendar
            </h1>
            <p className="text-muted-foreground mt-1">
              Manage your events, callbacks, and reminders
            </p>
          </div>
          <Button onClick={() => handleAddEventForDate(new Date())}>
            <Plus className="h-4 w-4 mr-1.5" /> New Event
          </Button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Calendar Grid */}
          <div className="lg:col-span-3 space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg font-semibold">
                    {format(currentMonth, 'MMMM, yyyy')}
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={goToToday}>Today</Button>
                    <Button variant="outline" size="icon" className="h-8 w-8" onClick={prevMonth}>
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="icon" className="h-8 w-8" onClick={nextMonth}>
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-4">
                {/* Weekday Headers */}
                <div className="grid grid-cols-7 mb-2">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                    <div key={day} className="text-center text-sm font-medium text-muted-foreground py-2">
                      {day}
                    </div>
                  ))}
                </div>

                {/* Calendar Days */}
                <div className="grid grid-cols-7 border-t border-l">
                  {calendarDays.map((day, index) => {
                    const dayCallbacks = getCallbacksForDate(day);
                    const dayEvents = getEventsForDate(day);
                    const isCurrentMonth = isSameMonth(day, currentMonth);
                    const isExpanded = expandedDate && isSameDay(day, expandedDate);
                    const isTodayDate = isToday(day);
                    const totalItems = dayCallbacks.length + dayEvents.length;

                    return (
                      <div
                        key={index}
                        className={cn(
                          'min-h-[100px] p-1.5 border-r border-b cursor-pointer transition-all duration-150',
                          !isCurrentMonth && 'bg-muted/30',
                          isExpanded && 'bg-primary/10 ring-2 ring-primary/30 ring-inset',
                          isTodayDate && !isExpanded && 'bg-accent/20',
                          'hover:bg-muted/50'
                        )}
                        onClick={() => handleDayClick(day)}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span
                            className={cn(
                              'text-sm font-medium w-7 h-7 flex items-center justify-center rounded-full',
                              !isCurrentMonth && 'text-muted-foreground/50',
                              isTodayDate && 'bg-primary text-primary-foreground',
                            )}
                          >
                            {format(day, 'd')}
                          </span>
                          {totalItems > 0 && (
                            <span className="text-[10px] font-medium text-muted-foreground bg-muted rounded-full px-1.5">
                              {totalItems}
                            </span>
                          )}
                        </div>

                        <div className="space-y-0.5 overflow-hidden max-h-[56px]">
                          {loading ? (
                            <Skeleton className="h-4 w-full" />
                          ) : (
                            <>
                              {dayEvents.slice(0, 2).map((event, i) => (
                                <div
                                  key={`e-${event.id}-${i}`}
                                  className="text-xs px-1.5 py-0.5 rounded truncate bg-primary/15 text-primary font-medium flex items-center gap-1"
                                >
                                  {event.repeat_type !== 'never' && <Repeat className="h-2.5 w-2.5 shrink-0" />}
                                  {event.title}
                                </div>
                              ))}
                              {dayCallbacks.slice(0, Math.max(0, 2 - dayEvents.length)).map(callback => (
                                <div
                                  key={callback.id}
                                  className={cn(
                                    'text-xs px-1.5 py-0.5 rounded truncate',
                                    callback.lead?.temperature === 'Hot' && 'bg-destructive/15 text-destructive',
                                    callback.lead?.temperature === 'Warm' && 'bg-warning/15 text-warning',
                                    callback.lead?.temperature === 'Cold' && 'bg-info/15 text-info',
                                    !callback.lead?.temperature && 'bg-muted text-muted-foreground',
                                  )}
                                >
                                  {callback.lead?.full_name || 'Callback'}
                                </div>
                              ))}
                              {totalItems > 2 && (
                                <div className="text-[10px] text-muted-foreground px-1">
                                  +{totalItems - 2} more
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            {/* Expanded Day View */}
            {expandedDate && (
              <DayExpandedView
                date={expandedDate}
                events={getEventsForDate(expandedDate)}
                callbacks={getCallbacksForDate(expandedDate)}
                onClose={() => setExpandedDate(null)}
                onAddEvent={() => handleAddEventForDate(expandedDate)}
                onEditEvent={handleEditEvent}
                onDeleteEvent={deleteEvent}
              />
            )}
          </div>

          {/* Sidebar */}
          <div className="space-y-4">
            {/* Quick Add */}
            <Card>
              <CardContent className="p-4">
                <Button className="w-full" onClick={() => handleAddEventForDate(new Date())}>
                  <Plus className="h-4 w-4 mr-1.5" /> Quick Add Event
                </Button>
              </CardContent>
            </Card>

            {/* Upcoming 7 Days */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Upcoming (7 Days)</CardTitle>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <div className="space-y-2">
                    {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
                  </div>
                ) : upcomingItems.length > 0 ? (
                  <div className="space-y-2">
                    {upcomingItems.map((item, i) => (
                      <div
                        key={i}
                        className={cn(
                          'flex items-center gap-2 p-2 rounded-lg text-sm',
                          item.type === 'event' ? 'bg-primary/5' : 'bg-muted/50'
                        )}
                      >
                        <div className={cn(
                          'w-1.5 h-8 rounded-full shrink-0',
                          item.type === 'event' ? 'bg-primary' : 'bg-warning',
                        )} />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate text-xs">{item.title}</p>
                          <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                            <Clock className="h-2.5 w-2.5" />
                            {format(item.date, 'EEE d')} · {item.time}
                            {item.repeat && (
                              <Badge variant="outline" className="text-[8px] px-1 py-0 ml-1">
                                <Repeat className="h-2 w-2" />
                              </Badge>
                            )}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-4">
                    Nothing upcoming
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* Add/Edit Event Dialog */}
      <AddEventDialog
        open={addEventOpen}
        onOpenChange={setAddEventOpen}
        onSave={handleSaveEvent}
        initialDate={selectedDate || new Date()}
        editEvent={editEvent}
      />
    </AppLayout>
  );
};

export default Calendar;
