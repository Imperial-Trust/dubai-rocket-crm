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
import { CallOutcome } from '@/types/crm';
import { cn } from '@/lib/utils';
import {
  Phone,
  PhoneOff,
  PhoneMissed,
  Clock,
  AlertCircle,
  Voicemail,
  XCircle,
} from 'lucide-react';

interface LogCallDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (outcome: CallOutcome, notes: string, duration?: string) => void;
  leadName: string;
  initialOutcome?: CallOutcome;
}

const callOutcomes: { outcome: CallOutcome; icon: React.ElementType; label: string; color: string }[] = [
  { outcome: 'Answered', icon: Phone, label: 'Answered', color: 'border-success bg-success/10 text-success' },
  { outcome: 'No Answer', icon: PhoneMissed, label: 'No Answer', color: 'border-warning bg-warning/10 text-warning' },
  { outcome: 'Busy', icon: PhoneOff, label: 'Busy', color: 'border-muted-foreground bg-muted text-muted-foreground' },
  { outcome: 'Call Back', icon: Clock, label: 'Call Back', color: 'border-info bg-info/10 text-info' },
  { outcome: 'Wrong Number', icon: XCircle, label: 'Wrong Number', color: 'border-destructive bg-destructive/10 text-destructive' },
  { outcome: 'Voicemail', icon: Voicemail, label: 'Voicemail', color: 'border-accent bg-accent/10 text-accent' },
];

export function LogCallDialog({ open, onOpenChange, onSave, leadName, initialOutcome }: LogCallDialogProps) {
  const [selectedOutcome, setSelectedOutcome] = useState<CallOutcome | null>(initialOutcome || null);
  const [notes, setNotes] = useState('');
  const [duration, setDuration] = useState('');

  const handleSave = () => {
    if (selectedOutcome) {
      onSave(selectedOutcome, notes, duration || undefined);
      setSelectedOutcome(null);
      setNotes('');
      setDuration('');
      onOpenChange(false);
    }
  };

  const handleClose = () => {
    setSelectedOutcome(null);
    setNotes('');
    setDuration('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[500px]">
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

          {/* Duration (only for Answered) */}
          {selectedOutcome === 'Answered' && (
            <div className="space-y-2">
              <Label htmlFor="duration">Call Duration</Label>
              <Input
                id="duration"
                placeholder="e.g., 5:30"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              />
            </div>
          )}

          {/* Notes */}
          <div className="space-y-2">
            <Label htmlFor="notes">Notes (optional)</Label>
            <Textarea
              id="notes"
              placeholder="Add any notes about the call..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="min-h-[100px] resize-none"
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