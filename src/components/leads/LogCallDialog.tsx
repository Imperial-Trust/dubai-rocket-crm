import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Calendar } from '@/components/ui/calendar';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CallOutcome, LeadTemperature, LeadStatus } from '@/types/crm';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import {
  Phone,
  PhoneOff,
  PhoneMissed,
  Clock,
  XCircle,
  Voicemail,
  Thermometer,
  CalendarIcon,
  Video,
} from 'lucide-react';

interface LogCallDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (data: CallLogData) => void;
  leadName: string;
  agentName?: string;
  initialOutcome?: CallOutcome;
}

export interface MeetingData {
  meetingDate: Date;
  meetingTime: string;
  withReminder: boolean;
  message: string;
  zoomLink?: string;
}

export interface CallLogData {
  outcome: CallOutcome;
  notes: string;
  duration?: string;
  temperature?: LeadTemperature;
  status?: LeadStatus;
  nextContactDate?: Date;
  nextContactTime?: string;
  meeting?: MeetingData;
}

const callOutcomes: { outcome: CallOutcome; icon: React.ElementType; label: string; color: string }[] = [
  { outcome: 'Answered', icon: Phone, label: 'Answered', color: 'border-success bg-success/10 text-success' },
  { outcome: 'No Answer', icon: PhoneMissed, label: 'No Answer', color: 'border-warning bg-warning/10 text-warning' },
  { outcome: 'Busy', icon: PhoneOff, label: 'Busy', color: 'border-muted-foreground bg-muted text-muted-foreground' },
  { outcome: 'Call Back', icon: Clock, label: 'Call Back', color: 'border-info bg-info/10 text-info' },
  { outcome: 'Wrong Number', icon: XCircle, label: 'Wrong Number', color: 'border-destructive bg-destructive/10 text-destructive' },
  { outcome: 'Voicemail', icon: Voicemail, label: 'Voicemail', color: 'border-accent bg-accent/10 text-accent' },
];

const temperatures: { value: LeadTemperature; label: string; color: string }[] = [
  { value: 'Cold', label: 'Cold', color: 'border-info bg-info/10 text-info' },
  { value: 'Warm', label: 'Warm', color: 'border-warning bg-warning/10 text-warning' },
  { value: 'Hot', label: 'Hot', color: 'border-destructive bg-destructive/10 text-destructive' },
];

const statusOptions: { value: LeadStatus; label: string }[] = [
  { value: 'New', label: 'New' },
  { value: 'Contacted', label: 'Contacted' },
  { value: 'Qualified', label: 'Qualified' },
  { value: 'Meeting', label: 'Meeting' },
  { value: 'Negotiation', label: 'Negotiation' },
];

const timeSlots = [
  '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30', '13:00', '13:30', '14:00', '14:30',
  '15:00', '15:30', '16:00', '16:30', '17:00', '17:30',
  '18:00', '18:30', '19:00', '19:30', '20:00',
];

export function LogCallDialog({ open, onOpenChange, onSave, leadName, agentName, initialOutcome }: LogCallDialogProps) {
  const [selectedOutcome, setSelectedOutcome] = useState<CallOutcome | null>(initialOutcome || null);
  const [notes, setNotes] = useState('');
  const [duration, setDuration] = useState('');
  const [temperature, setTemperature] = useState<LeadTemperature | null>(null);
  const [status, setStatus] = useState<LeadStatus | null>(null);
  const [nextContactDate, setNextContactDate] = useState<Date | undefined>();
  const [nextContactTime, setNextContactTime] = useState<string>('');
  const [calendarOpen, setCalendarOpen] = useState(false);

  // Meeting scheduling state
  const [scheduleMeeting, setScheduleMeeting] = useState(false);
  const [meetingDate, setMeetingDate] = useState<Date | undefined>();
  const [meetingTime, setMeetingTime] = useState('');
  const [meetingCalendarOpen, setMeetingCalendarOpen] = useState(false);
  const [withReminder, setWithReminder] = useState(true);
  const [meetingMessage, setMeetingMessage] = useState('');
  const [zoomLink, setZoomLink] = useState('');

  const handleSave = () => {
    if (selectedOutcome) {
      // Combine next contact date and time
      let finalNextContactDate = nextContactDate;
      if (nextContactDate && nextContactTime) {
        const [hours, minutes] = nextContactTime.split(':').map(Number);
        finalNextContactDate = new Date(nextContactDate);
        finalNextContactDate.setHours(hours, minutes, 0, 0);
      }

      const callData: CallLogData = {
        outcome: selectedOutcome,
        notes,
        duration: duration || undefined,
        temperature: temperature || undefined,
        status: status || undefined,
        nextContactDate: finalNextContactDate,
        nextContactTime: nextContactTime || undefined,
      };

      if (scheduleMeeting && meetingDate && meetingTime) {
        callData.meeting = {
          meetingDate,
          meetingTime,
          withReminder,
          message: meetingMessage || `Your meeting has been successfully scheduled for ${format(meetingDate, 'EEEE, MMMM d, yyyy')} at ${meetingTime}.`,
          zoomLink: zoomLink || undefined,
        };
      }

      onSave(callData);
      handleClose();
    }
  };

  const handleClose = () => {
    setSelectedOutcome(null);
    setNotes('');
    setDuration('');
    setTemperature(null);
    setStatus(null);
    setNextContactDate(undefined);
    setNextContactTime('');
    setScheduleMeeting(false);
    setMeetingDate(undefined);
    setMeetingTime('');
    setWithReminder(true);
    setMeetingMessage('');
    setZoomLink('');
    onOpenChange(false);
  };

  // Generate default meeting message when agent name or date changes
  const getDefaultMessage = (name: string, date?: Date, time?: string) => {
    if (!date || !time) return '';
    return `Your meeting with ${name} has been successfully scheduled for ${format(date, 'EEEE, MMMM d, yyyy')} at ${time}.`;
  };

  const handleMeetingDateChange = (date: Date | undefined) => {
    setMeetingDate(date);
    setMeetingCalendarOpen(false);
    if (!meetingMessage && date && meetingTime) {
      setMeetingMessage(getDefaultMessage(agentName || 'Your Agent', date, meetingTime));
    }
  };

  const handleMeetingTimeChange = (time: string) => {
    setMeetingTime(time);
    if (!meetingMessage && meetingDate && time) {
      setMeetingMessage(getDefaultMessage(agentName || 'Your Agent', meetingDate, time));
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[550px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Phone className="h-5 w-5 text-success" />
            Log Call
          </DialogTitle>
          <DialogDescription>
            Record the outcome of your call with {leadName}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          {/* Outcome Selection */}
          <div className="space-y-2">
            <Label>Call Outcome</Label>
            <div className="grid grid-cols-3 gap-2">
              {callOutcomes.map(({ outcome, icon: Icon, label, color }) => (
                <Button
                  key={outcome}
                  type="button"
                  variant="outline"
                  className={cn(
                    'flex flex-col items-center gap-1 h-auto py-3 border-2 transition-all',
                    selectedOutcome === outcome && color,
                    selectedOutcome === outcome && 'ring-2 ring-offset-2 ring-offset-background'
                  )}
                  onClick={() => setSelectedOutcome(outcome)}
                >
                  <Icon className="h-5 w-5" />
                  <span className="text-xs">{label}</span>
                </Button>
              ))}
            </div>
          </div>

          {/* Show additional options only when Answered is selected */}
          {selectedOutcome === 'Answered' && (
            <>
              {/* Duration */}
              <div className="space-y-2">
                <Label htmlFor="duration">Call Duration</Label>
                <Input
                  id="duration"
                  placeholder="e.g., 5:30"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                />
              </div>

              {/* Temperature Selection */}
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <Thermometer className="h-4 w-4" />
                  Lead Temperature (optional)
                </Label>
                <div className="flex gap-2">
                  {temperatures.map(({ value, label, color }) => (
                    <Button
                      key={value}
                      type="button"
                      variant="outline"
                      size="sm"
                      className={cn(
                        'flex-1 border-2 transition-all',
                        temperature === value && color,
                        temperature === value && 'ring-2 ring-offset-2 ring-offset-background'
                      )}
                      onClick={() => setTemperature(temperature === value ? null : value)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Status Selection */}
              <div className="space-y-2">
                <Label>Update Status (optional)</Label>
                <div className="flex flex-wrap gap-2">
                  {statusOptions.map(({ value, label }) => (
                    <Button
                      key={value}
                      type="button"
                      variant="outline"
                      size="sm"
                      className={cn(
                        'border-2 transition-all',
                        status === value && 'border-primary bg-primary/10 text-primary ring-2 ring-offset-2 ring-offset-background'
                      )}
                      onClick={() => setStatus(status === value ? null : value)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Schedule Meeting */}
              <div className="space-y-3 rounded-lg border p-4 bg-muted/30">
                <div className="flex items-center justify-between">
                  <Label className="flex items-center gap-2 cursor-pointer">
                    <Video className="h-4 w-4 text-primary" />
                    Schedule Meeting
                  </Label>
                  <Checkbox
                    checked={scheduleMeeting}
                    onCheckedChange={(checked) => setScheduleMeeting(checked === true)}
                  />
                </div>

                {scheduleMeeting && (
                  <div className="space-y-3 pt-2">
                    {/* With Reminder checkbox */}
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id="withReminder"
                        checked={withReminder}
                        onCheckedChange={(checked) => setWithReminder(checked === true)}
                      />
                      <Label htmlFor="withReminder" className="text-sm cursor-pointer">
                        With Reminder (email + SMS at 24h, 60min, 30min, 5min, 1min before)
                      </Label>
                    </div>

                    {/* Meeting Date */}
                    <div className="space-y-1">
                      <Label className="text-sm">Meeting Date</Label>
                      <Popover open={meetingCalendarOpen} onOpenChange={setMeetingCalendarOpen}>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            className={cn(
                              'w-full justify-start text-start font-normal',
                              !meetingDate && 'text-muted-foreground'
                            )}
                          >
                            <CalendarIcon className="me-2 h-4 w-4" />
                            {meetingDate ? format(meetingDate, 'PPP') : 'Pick a meeting date'}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={meetingDate}
                            onSelect={handleMeetingDateChange}
                            disabled={(date) => date < new Date()}
                            initialFocus
                            className={cn("p-3 pointer-events-auto")}
                          />
                        </PopoverContent>
                      </Popover>
                    </div>

                    {/* Meeting Time */}
                    <div className="space-y-1">
                      <Label className="text-sm">Meeting Time</Label>
                      <Select value={meetingTime} onValueChange={handleMeetingTimeChange}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select time" />
                        </SelectTrigger>
                        <SelectContent>
                          {timeSlots.map((slot) => (
                            <SelectItem key={slot} value={slot}>{slot}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Zoom Link */}
                    <div className="space-y-1">
                      <Label className="text-sm">Zoom/Meeting Link (optional)</Label>
                      <Input
                        placeholder="https://zoom.us/j/..."
                        value={zoomLink}
                        onChange={(e) => setZoomLink(e.target.value)}
                      />
                    </div>

                    {/* Editable Message */}
                    <div className="space-y-1">
                      <Label className="text-sm">Confirmation Message</Label>
                      <Textarea
                        placeholder="Customize the meeting confirmation message..."
                        value={meetingMessage}
                        onChange={(e) => setMeetingMessage(e.target.value)}
                        className="min-h-[60px] resize-none text-sm"
                      />
                      <p className="text-xs text-muted-foreground">
                        This message will be sent via email and SMS to the client.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Next Contact Date - Calendar picker */}
          <div className="space-y-2">
            <Label className="flex items-center gap-2">
              <CalendarIcon className="h-4 w-4" />
              Schedule Next Contact (optional)
            </Label>
            <div className="grid grid-cols-2 gap-2">
              <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      'w-full justify-start text-start font-normal',
                      !nextContactDate && 'text-muted-foreground'
                    )}
                  >
                    <CalendarIcon className="me-2 h-4 w-4" />
                    {nextContactDate ? format(nextContactDate, 'PPP') : 'Pick a date'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={nextContactDate}
                    onSelect={(date) => {
                      setNextContactDate(date);
                      setCalendarOpen(false);
                    }}
                    disabled={(date) => date < new Date()}
                    initialFocus
                    className={cn("p-3 pointer-events-auto")}
                  />
                </PopoverContent>
              </Popover>
              <Select value={nextContactTime} onValueChange={setNextContactTime}>
                <SelectTrigger className={cn(!nextContactTime && 'text-muted-foreground')}>
                  <SelectValue placeholder="Pick a time" />
                </SelectTrigger>
                <SelectContent>
                  {timeSlots.map((slot) => (
                    <SelectItem key={slot} value={slot}>
                      <span className="flex items-center gap-2">
                        <Clock className="h-3 w-3" />
                        {slot}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {nextContactDate && (
              <div className="flex items-center gap-2">
                {nextContactTime && (
                  <p className="text-xs text-muted-foreground">
                    Scheduled: {format(nextContactDate, 'MMM d')} at {nextContactTime}
                  </p>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs text-muted-foreground ms-auto"
                  onClick={() => { setNextContactDate(undefined); setNextContactTime(''); }}
                >
                  Clear
                </Button>
              </div>
            )}
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <Label htmlFor="notes">Notes (optional)</Label>
            <Textarea
              id="notes"
              placeholder="Add any notes about the call..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="min-h-[80px] resize-none"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!selectedOutcome}>
            Save Call Log
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
