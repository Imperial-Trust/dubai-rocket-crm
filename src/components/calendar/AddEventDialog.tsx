import { useState } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { CalendarEvent, CreateEventInput } from '@/hooks/useCalendarEvents';
import { format } from 'date-fns';
import { Plus, X, Bell, Mail, MessageCircle } from 'lucide-react';

const REPEAT_OPTIONS = [
  { value: 'never', label: 'Never' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Every 2 Weeks' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly (Birthdays)' },
];

const ALERT_OPTIONS = [
  { value: 'at_time', label: 'At time of event' },
  { value: '5min', label: '5 minutes before' },
  { value: '15min', label: '15 minutes before' },
  { value: '30min', label: '30 minutes before' },
  { value: '1hour', label: '1 hour before' },
  { value: '2hours', label: '2 hours before' },
  { value: '1day', label: '1 day before' },
];

interface Reminder {
  offset: string;
  channel: string;
}

interface AddEventDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (input: CreateEventInput) => Promise<unknown>;
  initialDate?: Date;
  editEvent?: CalendarEvent | null;
}

export function AddEventDialog({ open, onOpenChange, onSave, initialDate, editEvent }: AddEventDialogProps) {
  const [title, setTitle] = useState(editEvent?.title || '');
  const [eventDate, setEventDate] = useState(
    editEvent?.event_date || (initialDate ? format(initialDate, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'))
  );
  const [eventTime, setEventTime] = useState(editEvent?.event_time?.slice(0, 5) || '09:00');
  const [endTime, setEndTime] = useState(editEvent?.end_time?.slice(0, 5) || '');
  const [repeatType, setRepeatType] = useState(editEvent?.repeat_type || 'never');
  const [notes, setNotes] = useState(editEvent?.notes || '');
  const [url, setUrl] = useState(editEvent?.url || '');
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [saving, setSaving] = useState(false);

  // Reminder add
  const [selectedOffset, setSelectedOffset] = useState('30min');
  const [emailChannel, setEmailChannel] = useState(true);
  const [telegramChannel, setTelegramChannel] = useState(false);

  const addReminder = () => {
    if (reminders.length >= 3) return;
    const channels: string[] = [];
    if (emailChannel) channels.push('email');
    if (telegramChannel) channels.push('telegram');
    if (channels.length === 0) channels.push('email');

    // Add one reminder per channel
    const newReminders = channels
      .filter(ch => !reminders.some(r => r.offset === selectedOffset && r.channel === ch))
      .map(ch => ({ offset: selectedOffset, channel: ch }));

    const total = reminders.length + newReminders.length;
    if (total > 3) {
      return;
    }
    setReminders(prev => [...prev, ...newReminders].slice(0, 3));
  };

  const removeReminder = (index: number) => {
    setReminders(prev => prev.filter((_, i) => i !== index));
  };

  const handleSave = async () => {
    if (!title.trim() || !eventDate || !eventTime) return;
    setSaving(true);
    await onSave({
      title: title.trim(),
      event_date: eventDate,
      event_time: eventTime + ':00',
      end_time: endTime ? endTime + ':00' : undefined,
      repeat_type: repeatType,
      notes: notes.trim() || undefined,
      url: url.trim() || undefined,
      reminders,
    });
    setSaving(false);
    resetForm();
    onOpenChange(false);
  };

  const resetForm = () => {
    setTitle('');
    setEventTime('09:00');
    setEndTime('');
    setRepeatType('never');
    setNotes('');
    setUrl('');
    setReminders([]);
  };

  const getOffsetLabel = (offset: string) =>
    ALERT_OPTIONS.find(a => a.value === offset)?.label || offset;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="h-5 w-5" />
            {editEvent ? 'Edit Event' : 'New Event'}
          </DialogTitle>
          <DialogDescription>
            Create an event and set up to 3 reminders via Email or Telegram.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Title */}
          <div className="space-y-1.5">
            <Label htmlFor="event-title">Event Name *</Label>
            <Input
              id="event-title"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Client meeting, Birthday, Follow-up..."
            />
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>Date *</Label>
              <Input type="date" value={eventDate} onChange={e => setEventDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Start Time *</Label>
              <Input type="time" value={eventTime} onChange={e => setEventTime(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>End Time</Label>
              <Input type="time" value={endTime} onChange={e => setEndTime(e.target.value)} />
            </div>
          </div>

          {/* Repeat */}
          <div className="space-y-1.5">
            <Label>Repeat</Label>
            <Select value={repeatType} onValueChange={setRepeatType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {REPEAT_OPTIONS.map(opt => (
                  <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Reminders */}
          <div className="space-y-2">
            <Label className="flex items-center gap-1.5">
              <Bell className="h-4 w-4" /> Reminders ({reminders.length}/3)
            </Label>

            {/* Current reminders */}
            {reminders.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {reminders.map((r, i) => (
                  <Badge key={i} variant="secondary" className="flex items-center gap-1.5 py-1">
                    {r.channel === 'email' ? <Mail className="h-3 w-3" /> : <MessageCircle className="h-3 w-3" />}
                    {getOffsetLabel(r.offset)}
                    <button aria-label="Remove reminder" onClick={() => removeReminder(i)}>
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            )}

            {reminders.length < 3 && (
              <div className="flex items-end gap-2 p-3 rounded-lg border bg-muted/30">
                <div className="flex-1 space-y-1.5">
                  <Label className="text-xs">When</Label>
                  <Select value={selectedOffset} onValueChange={setSelectedOffset}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {ALERT_OPTIONS.map(opt => (
                        <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Via</Label>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 text-xs">
                      <Checkbox checked={emailChannel} onCheckedChange={v => setEmailChannel(!!v)} />
                      <Mail className="h-3 w-3" /> Email
                    </label>
                    <label className="flex items-center gap-1.5 text-xs">
                      <Checkbox checked={telegramChannel} onCheckedChange={v => setTelegramChannel(!!v)} />
                      <MessageCircle className="h-3 w-3" /> Telegram
                    </label>
                  </div>
                </div>
                <Button aria-label="Add reminder" size="sm" variant="outline" className="h-8" onClick={addReminder}>
                  <Plus className="h-3 w-3" />
                </Button>
              </div>
            )}
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <Label>Notes</Label>
            <Textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Add any notes about this event..."
              rows={3}
            />
          </div>

          {/* URL */}
          <div className="space-y-1.5">
            <Label>URL / Link</Label>
            <Input
              value={url}
              onChange={e => setUrl(e.target.value)}
              placeholder="https://zoom.us/j/... or any link"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={!title.trim() || !eventDate || !eventTime || saving}>
            {saving ? 'Saving...' : editEvent ? 'Update Event' : 'Create Event'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
