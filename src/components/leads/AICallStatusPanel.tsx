import { useState, useEffect, useCallback } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Lead } from '@/types/crm';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { 
  Phone, 
  PhoneOff, 
  PhoneCall, 
  Loader2, 
  CheckCircle2, 
  XCircle, 
  Clock,
  Bot,
  Save,
  AlertCircle
} from 'lucide-react';
import { cn } from '@/lib/utils';

// Call status types matching Twilio/backend
type CallStatus = 
  | 'pending'      // Initial state when call is being set up
  | 'initiating'   // Legacy - connecting to phone network
  | 'ringing'
  | 'in_progress'
  | 'completed'
  | 'no_answer'
  | 'busy'
  | 'failed'
  | 'canceled';

interface CallInteraction {
  id: string;
  status: CallStatus;
  call_duration_seconds: number | null;
  transcript: string | null;
  summary: string | null;
  sentiment: string | null;
  metadata: {
    to_number?: string;
    from_number?: string;
    twilio_call_sid?: string;
    twilio_status?: string;
    voice_name?: string;
    [key: string]: unknown;
  } | null;
  created_at: string;
  completed_at: string | null;
}

interface AICallStatusPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lead: Lead;
  interactionId: string | null;
  voiceName: string;
  onCallComplete: (notes: string, status: CallStatus) => void;
}

const statusConfig: Record<CallStatus, { 
  label: string; 
  icon: typeof Phone; 
  color: string;
  bgColor: string;
  description: string;
}> = {
  pending: { 
    label: 'Initiating Call', 
    icon: Loader2, 
    color: 'text-muted-foreground',
    bgColor: 'bg-muted',
    description: 'Setting up the call...'
  },
  initiating: { 
    label: 'Connecting', 
    icon: Loader2, 
    color: 'text-muted-foreground',
    bgColor: 'bg-muted',
    description: 'Connecting to phone network...'
  },
  ringing: { 
    label: 'Ringing', 
    icon: PhoneCall, 
    color: 'text-info',
    bgColor: 'bg-info/10',
    description: 'Waiting for lead to answer...'
  },
  in_progress: { 
    label: 'Call In Progress', 
    icon: Phone, 
    color: 'text-success',
    bgColor: 'bg-success/10',
    description: 'AI is speaking with the lead'
  },
  completed: { 
    label: 'Call Completed', 
    icon: CheckCircle2, 
    color: 'text-success',
    bgColor: 'bg-success/10',
    description: 'Call ended successfully'
  },
  no_answer: { 
    label: 'No Answer', 
    icon: PhoneOff, 
    color: 'text-warning',
    bgColor: 'bg-warning/10',
    description: 'Lead did not pick up'
  },
  busy: { 
    label: 'Line Busy', 
    icon: PhoneOff, 
    color: 'text-warning',
    bgColor: 'bg-warning/10',
    description: 'Line was busy'
  },
  failed: { 
    label: 'Call Failed', 
    icon: XCircle, 
    color: 'text-destructive',
    bgColor: 'bg-destructive/10',
    description: 'Could not connect the call'
  },
  canceled: { 
    label: 'Call Canceled', 
    icon: XCircle, 
    color: 'text-muted-foreground',
    bgColor: 'bg-muted',
    description: 'Call was canceled'
  },
};

export function AICallStatusPanel({
  open,
  onOpenChange,
  lead,
  interactionId,
  voiceName,
  onCallComplete,
}: AICallStatusPanelProps) {
  const [interaction, setInteraction] = useState<CallInteraction | null>(null);
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [elapsedTime, setElapsedTime] = useState(0);
  
  const currentStatus = interaction?.status || 'pending';
  const config = statusConfig[currentStatus as CallStatus] || statusConfig.pending;
  const StatusIcon = config.icon;
  
  const isCallEnded = ['completed', 'no_answer', 'busy', 'failed', 'canceled'].includes(currentStatus);
  const isCallActive = ['ringing', 'in_progress'].includes(currentStatus);
  const isInitiating = ['pending', 'initiating'].includes(currentStatus);

  // Subscribe to real-time updates for this interaction
  useEffect(() => {
    if (!interactionId || !open) return;

    // Initial fetch
    const fetchInteraction = async () => {
      const { data, error } = await supabase
        .from('ai_channel_interactions')
        .select('*')
        .eq('id', interactionId)
        .single();
      
      if (!error && data) {
        setInteraction(data as CallInteraction);
      }
    };
    
    fetchInteraction();

    // Real-time subscription
    const channel = supabase
      .channel(`call-status-${interactionId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'ai_channel_interactions',
          filter: `id=eq.${interactionId}`,
        },
        (payload) => {
          console.log('Call status update:', payload.new);
          setInteraction(payload.new as CallInteraction);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [interactionId, open]);

  // Elapsed time counter for active calls
  useEffect(() => {
    if (!isCallActive || !interaction) {
      setElapsedTime(0);
      return;
    }

    const startTime = new Date(interaction.created_at).getTime();
    
    const interval = setInterval(() => {
      setElapsedTime(Math.floor((Date.now() - startTime) / 1000));
    }, 1000);

    return () => clearInterval(interval);
  }, [isCallActive, interaction]);

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleSaveNotes = async () => {
    setIsSaving(true);
    try {
      onCallComplete(notes, currentStatus);
      toast.success('Call notes saved to timeline');
      setNotes('');
      onOpenChange(false);
    } catch (error) {
      console.error('Error saving notes:', error);
      toast.error('Failed to save notes');
    } finally {
      setIsSaving(false);
    }
  };

  const handleStopCall = async (graceful: boolean = false) => {
    setIsStopping(true);
    try {
      const { data, error } = await supabase.functions.invoke('twilio-stop-call', {
        body: { 
          callSid: interaction?.metadata?.twilio_call_sid || null,
          graceful,
          interactionId: interactionId,
        },
      });

      if (error) throw error;
      toast.success(graceful ? 'Call ending gracefully...' : 'Call stopped');
      
      // Manually update local state since realtime may not fire fast enough
      setInteraction(prev => prev ? { ...prev, status: 'canceled' as CallStatus, completed_at: new Date().toISOString() } : prev);
    } catch (error) {
      console.error('Error stopping call:', error);
      toast.error('Failed to stop call. Use "Dismiss panel" below.');
    } finally {
      setIsStopping(false);
    }
  };

  const handleForceDismiss = async () => {
    setIsStopping(true);
    try {
      const { error } = await supabase.functions.invoke('twilio-stop-call', {
        body: { interactionId },
      });

      if (error) throw error;
      
      // Immediately update local state and close
      setInteraction(prev => prev ? { ...prev, status: 'failed' as CallStatus, completed_at: new Date().toISOString() } : prev);
      toast.success('Panel dismissed');
      onOpenChange(false);
    } catch (error) {
      console.error('Error dismissing:', error);
      // Force close anyway - the user wants to dismiss
      toast.warning('Could not update backend, but closing panel');
      onOpenChange(false);
    } finally {
      setIsStopping(false);
    }
  };

  const handleClose = () => {
    if (isCallEnded) {
      // Allow closing after call ends
      onOpenChange(false);
      setNotes('');
    } else {
      // Warn if trying to close during active call
      toast.warning('Call is still in progress. Use Stop Call first.');
    }
  };

  return (
    <Sheet open={open} onOpenChange={handleClose}>
      <SheetContent className="w-[400px] sm:w-[450px]">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-accent" />
            AI Voice Call
          </SheetTitle>
          <SheetDescription>
            Calling {lead.full_name} with {voiceName} voice
          </SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-6">
          {/* Status Display */}
          <div className={cn(
            'rounded-xl p-6 text-center',
            config.bgColor
          )}>
            <div className={cn(
              'inline-flex items-center justify-center h-20 w-20 rounded-full mb-4',
              config.bgColor,
              'border-2',
              config.color.replace('text-', 'border-')
            )}>
              <StatusIcon className={cn(
                'h-10 w-10',
                config.color,
                isInitiating && 'animate-spin',
                currentStatus === 'ringing' && 'animate-pulse'
              )} />
            </div>
            
            <h3 className={cn('text-xl font-semibold', config.color)}>
              {config.label}
            </h3>
            <p className="text-sm text-muted-foreground mt-1">
              {config.description}
            </p>
            
            {/* Duration display */}
            {(isCallActive || (isCallEnded && interaction?.call_duration_seconds)) && (
              <div className="mt-4 flex items-center justify-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <span className="text-lg font-mono">
                  {isCallEnded 
                    ? formatDuration(interaction?.call_duration_seconds || 0)
                    : formatDuration(elapsedTime)
                  }
                </span>
              </div>
            )}

            {/* Progress indicator for active calls */}
            {isCallActive && (
              <div className="mt-4">
                <Progress value={undefined} className="h-1" />
              </div>
            )}
          </div>

          {/* Phone number being called */}
          <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
            <span className="text-sm text-muted-foreground">Calling</span>
            <Badge variant="outline" className="font-mono">
              {lead.phone}
            </Badge>
          </div>

          {/* Transcript preview (if available) */}
          {interaction?.transcript && (
            <div className="space-y-2">
              <Label className="text-sm font-medium">Transcript Preview</Label>
              <div className="p-3 rounded-lg bg-muted/50 text-sm max-h-[120px] overflow-y-auto">
                {interaction.transcript}
              </div>
            </div>
          )}

          {/* AI Summary (if available) */}
          {interaction?.summary && (
            <div className="space-y-2">
              <Label className="text-sm font-medium flex items-center gap-2">
                <Bot className="h-4 w-4 text-accent" />
                AI Summary
              </Label>
              <div className="p-3 rounded-lg bg-accent/5 border border-accent/20 text-sm">
                {interaction.summary}
              </div>
            </div>
          )}

          {/* Sentiment badge */}
          {interaction?.sentiment && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">Sentiment:</span>
              <Badge className={cn(
                interaction.sentiment === 'positive' && 'bg-success/10 text-success',
                interaction.sentiment === 'neutral' && 'bg-muted text-muted-foreground',
                interaction.sentiment === 'negative' && 'bg-destructive/10 text-destructive'
              )}>
                {interaction.sentiment}
              </Badge>
            </div>
          )}

          {/* Notes input (shown when call ends) */}
          {isCallEnded && (
            <div className="space-y-2">
              <Label className="text-sm font-medium">Add Notes (Optional)</Label>
              <Textarea
                placeholder="Add any notes about this call..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
              />
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-2 pt-4">
            {isCallEnded ? (
              <>
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    onOpenChange(false);
                    setNotes('');
                  }}
                >
                  Dismiss
                </Button>
                <Button
                  className="flex-1 gap-2"
                  onClick={handleSaveNotes}
                  disabled={isSaving}
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Save to Timeline
                </Button>
              </>
            ) : (
              <div className="flex-1 flex flex-col gap-2">
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    className="flex-1 gap-2"
                    onClick={() => handleStopCall(true)}
                    disabled={isStopping}
                  >
                    {isStopping ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Phone className="h-4 w-4" />
                    )}
                    End Politely
                  </Button>
                  <Button
                    variant="destructive"
                    className="flex-1 gap-2"
                    onClick={() => handleStopCall(false)}
                    disabled={isStopping}
                  >
                    {isStopping ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <PhoneOff className="h-4 w-4" />
                    )}
                    Hang Up
                  </Button>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs text-muted-foreground"
                  onClick={handleForceDismiss}
                  disabled={isStopping}
                >
                  Call already ended? Dismiss panel
                </Button>
              </div>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
