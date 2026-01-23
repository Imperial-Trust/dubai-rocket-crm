import { useState, useMemo } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { mockLeads } from '@/data/mockData';
import { Lead } from '@/types/crm';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  User,
  Phone,
  Download,
} from 'lucide-react';
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  addDays,
  addMonths,
  subMonths,
  isSameMonth,
  isSameDay,
  isToday,
} from 'date-fns';
import { cn } from '@/lib/utils';
import { useNavigate } from 'react-router-dom';
import { CalendarExportButton } from '@/components/calendar/CalendarExportButton';

// Define callbacks for leads (mock data - in real app this would come from DB)
interface ScheduledCallback {
  leadId: string;
  leadName: string;
  phone: string;
  scheduledDate: Date;
  notes?: string;
  temperature?: 'Cold' | 'Warm' | 'Hot';
}

// Generate mock scheduled callbacks based on leads
const generateMockCallbacks = (): ScheduledCallback[] => {
  const callbacks: ScheduledCallback[] = [];
  const today = new Date();
  
  // Create callbacks for different days
  mockLeads.forEach((lead, index) => {
    // Spread callbacks across different dates
    const daysOffset = (index * 3) % 14 - 2; // Some in past, some in future
    const scheduledDate = addDays(today, daysOffset);
    
    callbacks.push({
      leadId: lead.id,
      leadName: lead.full_name,
      phone: lead.phone,
      scheduledDate,
      notes: lead.lead_notes,
      temperature: lead.temperature,
    });
  });
  
  return callbacks;
};

const Calendar = () => {
  const navigate = useNavigate();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [scheduledCallbacks] = useState<ScheduledCallback[]>(generateMockCallbacks());

  // Get callbacks for a specific date
  const getCallbacksForDate = (date: Date) => {
    return scheduledCallbacks.filter(callback => 
      isSameDay(callback.scheduledDate, date)
    );
  };

  // Get callbacks for selected date
  const selectedDateCallbacks = selectedDate 
    ? getCallbacksForDate(selectedDate) 
    : [];

  // Generate calendar days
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
  const goToToday = () => {
    setCurrentMonth(new Date());
    setSelectedDate(new Date());
  };

  const getTemperatureColor = (temperature?: 'Cold' | 'Warm' | 'Hot') => {
    switch (temperature) {
      case 'Hot': return 'bg-destructive/80 text-destructive-foreground';
      case 'Warm': return 'bg-warning/80 text-warning-foreground';
      case 'Cold': return 'bg-info/80 text-info-foreground';
      default: return 'bg-primary/80 text-primary-foreground';
    }
  };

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
              View all scheduled callbacks and next contact dates
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Calendar Grid */}
          <div className="lg:col-span-3">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg font-semibold">
                    {format(currentMonth, 'MMMM, yyyy')}
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={goToToday}>
                      Today
                    </Button>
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
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                    <div
                      key={day}
                      className="text-center text-sm font-medium text-muted-foreground py-2"
                    >
                      {day}
                    </div>
                  ))}
                </div>

                {/* Calendar Days */}
                <div className="grid grid-cols-7 border-t border-l">
                  {calendarDays.map((day, index) => {
                    const dayCallbacks = getCallbacksForDate(day);
                    const isCurrentMonth = isSameMonth(day, currentMonth);
                    const isSelected = selectedDate && isSameDay(day, selectedDate);
                    const isTodayDate = isToday(day);

                    return (
                      <div
                        key={index}
                        className={cn(
                          'min-h-[100px] p-1 border-r border-b cursor-pointer transition-colors',
                          !isCurrentMonth && 'bg-muted/30',
                          isSelected && 'bg-primary/10',
                          isTodayDate && 'bg-accent/20',
                          'hover:bg-muted/50'
                        )}
                        onClick={() => setSelectedDate(day)}
                      >
                        <div className="flex items-center justify-end mb-1">
                          <span
                            className={cn(
                              'text-sm font-medium w-7 h-7 flex items-center justify-center rounded-full',
                              !isCurrentMonth && 'text-muted-foreground/50',
                              isTodayDate && 'bg-primary text-primary-foreground',
                              isSelected && !isTodayDate && 'bg-accent text-accent-foreground'
                            )}
                          >
                            {format(day, 'd')}
                          </span>
                        </div>
                        
                        {/* Lead callbacks for this day */}
                        <div className="space-y-0.5 overflow-hidden max-h-[60px]">
                          {dayCallbacks.slice(0, 2).map((callback) => (
                            <div
                              key={callback.leadId}
                              className={cn(
                                'text-xs px-1.5 py-0.5 rounded truncate cursor-pointer',
                                getTemperatureColor(callback.temperature)
                              )}
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(`/leads/${callback.leadId}`);
                              }}
                            >
                              {callback.leadName}
                            </div>
                          ))}
                          {dayCallbacks.length > 2 && (
                            <div className="text-xs text-muted-foreground px-1">
                              +{dayCallbacks.length - 2} more
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Sidebar - Selected Date Details */}
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">
                  {selectedDate 
                    ? format(selectedDate, 'EEEE, MMMM d, yyyy')
                    : 'Select a date'
                  }
                </CardTitle>
              </CardHeader>
              <CardContent>
                {selectedDate ? (
                  selectedDateCallbacks.length > 0 ? (
                    <div className="space-y-3">
                      {selectedDateCallbacks.map((callback) => (
                        <div
                          key={callback.leadId}
                          className="p-3 rounded-lg border bg-card hover:bg-muted/50 transition-colors"
                        >
                          <div 
                            className="cursor-pointer"
                            onClick={() => navigate(`/leads/${callback.leadId}`)}
                          >
                            <div className="flex items-center gap-2 mb-1">
                              <User className="h-4 w-4 text-muted-foreground" />
                              <span className="font-medium text-sm">{callback.leadName}</span>
                            </div>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                              <Phone className="h-3 w-3" />
                              {callback.phone}
                            </div>
                            {callback.temperature && (
                              <div className="mt-2">
                                <span className={cn(
                                  'text-xs px-2 py-0.5 rounded-full',
                                  callback.temperature === 'Hot' && 'bg-destructive/10 text-destructive',
                                  callback.temperature === 'Warm' && 'bg-warning/10 text-warning',
                                  callback.temperature === 'Cold' && 'bg-info/10 text-info',
                                )}>
                                  {callback.temperature}
                                </span>
                              </div>
                            )}
                            {callback.notes && (
                              <p className="text-xs text-muted-foreground mt-2 line-clamp-2">
                                {callback.notes}
                              </p>
                            )}
                          </div>
                          
                          {/* Calendar Export Button */}
                          <div className="mt-3 pt-2 border-t">
                            <CalendarExportButton
                              event={{
                                title: `Callback: ${callback.leadName}`,
                                description: `Phone: ${callback.phone}\n${callback.notes || ''}`,
                                startDate: callback.scheduledDate,
                              }}
                              size="sm"
                              variant="ghost"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-6">
                      <CalendarDays className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
                      <p className="text-sm text-muted-foreground">No callbacks scheduled</p>
                    </div>
                  )
                ) : (
                  <div className="text-center py-6">
                    <CalendarDays className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
                    <p className="text-sm text-muted-foreground">Click a date to see scheduled callbacks</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Upcoming Callbacks Summary */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Upcoming Today</CardTitle>
              </CardHeader>
              <CardContent>
                {getCallbacksForDate(new Date()).length > 0 ? (
                  <div className="space-y-2">
                    {getCallbacksForDate(new Date()).map((callback) => (
                      <div
                        key={callback.leadId}
                        className="flex items-center gap-2 p-2 rounded bg-muted/50 cursor-pointer hover:bg-muted transition-colors"
                        onClick={() => navigate(`/leads/${callback.leadId}`)}
                      >
                        <div className={cn(
                          'w-2 h-2 rounded-full',
                          callback.temperature === 'Hot' && 'bg-destructive',
                          callback.temperature === 'Warm' && 'bg-warning',
                          callback.temperature === 'Cold' && 'bg-info',
                          !callback.temperature && 'bg-primary',
                        )} />
                        <span className="text-sm font-medium truncate">{callback.leadName}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-4">
                    No callbacks for today
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AppLayout>
  );
};

export default Calendar;
