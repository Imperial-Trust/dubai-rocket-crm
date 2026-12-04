import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import { Calendar, Download, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';

interface CalendarEvent {
  title: string;
  description?: string;
  startDate: Date;
  endDate?: Date;
  location?: string;
}

interface CalendarExportButtonProps {
  event: CalendarEvent;
  variant?: 'default' | 'outline' | 'ghost' | 'secondary';
  size?: 'default' | 'sm' | 'lg' | 'icon';
}

export function CalendarExportButton({ event, variant = 'outline', size = 'sm' }: CalendarExportButtonProps) {
  const [isExporting, setIsExporting] = useState(false);

  const formatDateForICS = (date: Date): string => {
    return format(date, "yyyyMMdd'T'HHmmss");
  };

  const formatDateForGoogle = (date: Date): string => {
    return format(date, "yyyyMMdd'T'HHmmss");
  };

  const generateICSContent = (): string => {
    const startDate = formatDateForICS(event.startDate);
    const endDate = event.endDate ? formatDateForICS(event.endDate) : formatDateForICS(new Date(event.startDate.getTime() + 30 * 60000));
    
    return `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//CRM//Callback Reminder//EN
CALSCALE:GREGORIAN
METHOD:PUBLISH
BEGIN:VEVENT
DTSTART:${startDate}
DTEND:${endDate}
SUMMARY:${event.title}
DESCRIPTION:${event.description || ''}
LOCATION:${event.location || ''}
BEGIN:VALARM
TRIGGER:-PT30M
ACTION:DISPLAY
DESCRIPTION:Reminder: ${event.title}
END:VALARM
BEGIN:VALARM
TRIGGER:-PT10M
ACTION:DISPLAY
DESCRIPTION:Reminder: ${event.title}
END:VALARM
BEGIN:VALARM
TRIGGER:-PT5M
ACTION:DISPLAY
DESCRIPTION:Reminder: ${event.title}
END:VALARM
BEGIN:VALARM
TRIGGER:PT0M
ACTION:DISPLAY
DESCRIPTION:Callback Now: ${event.title}
END:VALARM
END:VEVENT
END:VCALENDAR`;
  };

  const downloadICS = () => {
    setIsExporting(true);
    try {
      const icsContent = generateICSContent();
      const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `callback-${format(event.startDate, 'yyyy-MM-dd-HHmm')}.ics`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success('Calendar event downloaded! Open with your calendar app.');
    } catch (error) {
      toast.error('Failed to generate calendar file');
    } finally {
      setIsExporting(false);
    }
  };

  const openGoogleCalendar = () => {
    const startDate = formatDateForGoogle(event.startDate);
    const endDate = event.endDate 
      ? formatDateForGoogle(event.endDate) 
      : formatDateForGoogle(new Date(event.startDate.getTime() + 30 * 60000));
    
    const url = new URL('https://calendar.google.com/calendar/render');
    url.searchParams.set('action', 'TEMPLATE');
    url.searchParams.set('text', event.title);
    url.searchParams.set('dates', `${startDate}/${endDate}`);
    if (event.description) url.searchParams.set('details', event.description);
    if (event.location) url.searchParams.set('location', event.location);
    
    window.open(url.toString(), '_blank');
    toast.success('Opening Google Calendar...');
  };

  const openOutlookCalendar = () => {
    const startDate = event.startDate.toISOString();
    const endDate = event.endDate 
      ? event.endDate.toISOString() 
      : new Date(event.startDate.getTime() + 30 * 60000).toISOString();
    
    const url = new URL('https://outlook.live.com/calendar/0/deeplink/compose');
    url.searchParams.set('subject', event.title);
    url.searchParams.set('startdt', startDate);
    url.searchParams.set('enddt', endDate);
    if (event.description) url.searchParams.set('body', event.description);
    if (event.location) url.searchParams.set('location', event.location);
    
    window.open(url.toString(), '_blank');
    toast.success('Opening Outlook Calendar...');
  };

  const openAppleCalendar = () => {
    // For Apple Calendar, we use the ICS file which opens in Apple Calendar on macOS/iOS
    downloadICS();
    toast.info('ICS file downloaded. Open it to add to Apple Calendar.');
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={variant} size={size} disabled={isExporting}>
          <Calendar className="h-4 w-4 me-2" />
          Add to Calendar
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Add to Calendar</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={openGoogleCalendar}>
          <ExternalLink className="h-4 w-4 me-2" />
          Google Calendar
        </DropdownMenuItem>
        <DropdownMenuItem onClick={openOutlookCalendar}>
          <ExternalLink className="h-4 w-4 me-2" />
          Microsoft Outlook
        </DropdownMenuItem>
        <DropdownMenuItem onClick={openAppleCalendar}>
          <Download className="h-4 w-4 me-2" />
          Apple Calendar (iCal)
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={downloadICS}>
          <Download className="h-4 w-4 me-2" />
          Download .ics File
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
