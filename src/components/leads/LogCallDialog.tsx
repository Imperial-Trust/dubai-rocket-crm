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
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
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
} from 'lucide-react';

interface LogCallDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (data: CallLogData) => void;
  leadName: string;
  initialOutcome?: CallOutcome;
}

export interface CallLogData {
  outcome: CallOutcome;
  notes: string;
  duration?: string;
  temperature?: LeadTemperature;
  status?: LeadStatus;
  nextContactDate?: Date;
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

export function LogCallDialog({ open, onOpenChange, onSave, leadName, initialOutcome }: LogCallDialogProps) {
  const [selectedOutcome, setSelectedOutcome] = useState<CallOutcome | null>(initialOutcome || null);
  const [notes, setNotes] = useState('');
  const [duration, setDuration] = useState('');
  const [temperature, setTemperature] = useState<LeadTemperature | null>(null);
  const [status, setStatus] = useState<LeadStatus | null>(null);
  const [nextContactDate, setNextContactDate] = useState<Date | undefined>();
  const [calendarOpen, setCalendarOpen] = useState(false);

  const handleSave = () => {
    if (selectedOutcome) {
      onSave({
        outcome: selectedOutcome,
        notes,
        duration: duration || undefined,
        temperature: temperature || undefined,
        status: status || undefined,
        nextContactDate,
      });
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
    onOpenChange(false);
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
            </>
          )}

          {/* Next Contact Date - Calendar picker */}
          <div className="space-y-2">
            <Label className="flex items-center gap-2">
              <CalendarIcon className="h-4 w-4" />
              Schedule Next Contact (optional)
            </Label>
            <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    'w-full justify-start text-left font-normal',
                    !nextContactDate && 'text-muted-foreground'
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {nextContactDate ? format(nextContactDate, 'PPP') : 'Pick a date for next contact'}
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
            {nextContactDate && (
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-muted-foreground"
                onClick={() => setNextContactDate(undefined)}
              >
                Clear date
              </Button>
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
