import { useState } from 'react';
import { Lead } from '@/types/crm';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Phone, Bot, User, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';

// ElevenLabs preset voices
const PRESET_VOICES = [
  { id: 'nPczCjzI2devNBz1zQrb', name: 'Brian', description: 'Professional male voice' },
  { id: 'FGY2WhTYpPnrIDTdsKH5', name: 'Laura', description: 'Warm female voice' },
  { id: 'JBFqnCBsd6RMkjVDRZzb', name: 'George', description: 'Authoritative male voice' },
  { id: 'onwK4e9ZLuTAKqWW03F9', name: 'Daniel', description: 'Friendly male voice' },
  { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Sarah', description: 'Clear female voice' },
  { id: 'XrExE9yKIg1WjnnlVkGX', name: 'Matilda', description: 'Natural female voice' },
] as const;

interface AIVoiceCallDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lead: Lead;
  userVoice?: { id: string; name: string } | null;
  defaultVoiceId?: string | null;
  onStartCall: (voiceId: string, voiceName: string) => void;
  isLoading?: boolean;
}

export function AIVoiceCallDialog({
  open,
  onOpenChange,
  lead,
  userVoice,
  defaultVoiceId,
  onStartCall,
  isLoading = false,
}: AIVoiceCallDialogProps) {
  const [selectedVoice, setSelectedVoice] = useState<string>(() => {
    if (defaultVoiceId) return defaultVoiceId;
    if (userVoice?.id) return userVoice.id;
    return PRESET_VOICES[0].id;
  });

  const handleStartCall = () => {
    const preset = PRESET_VOICES.find((v) => v.id === selectedVoice);
    const voiceName = preset?.name || userVoice?.name || 'Custom Voice';
    onStartCall(selectedVoice, voiceName);
  };

  const getVoiceName = () => {
    if (selectedVoice === userVoice?.id) return userVoice.name;
    return PRESET_VOICES.find((v) => v.id === selectedVoice)?.name || 'Unknown';
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-primary" />
            AI Voice Call
          </DialogTitle>
          <DialogDescription>
            Select an AI voice to call <span className="font-medium">{lead.full_name}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <Label className="text-sm font-medium">Choose Voice</Label>
          
          <RadioGroup value={selectedVoice} onValueChange={setSelectedVoice} className="space-y-2">
            {/* User's personal voice clone */}
            {userVoice && (
              <div
                className={cn(
                  'flex items-center space-x-3 rounded-lg border p-3 cursor-pointer transition-colors',
                  selectedVoice === userVoice.id
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:border-primary/50'
                )}
                onClick={() => setSelectedVoice(userVoice.id)}
              >
                <RadioGroupItem value={userVoice.id} id="user-voice" />
                <div className="flex items-center gap-2 flex-1">
                  <div className="h-8 w-8 rounded-full bg-accent/20 flex items-center justify-center">
                    <User className="h-4 w-4 text-accent" />
                  </div>
                  <div>
                    <Label htmlFor="user-voice" className="font-medium cursor-pointer">
                      {userVoice.name}
                    </Label>
                    <p className="text-xs text-muted-foreground">Your personal AI voice</p>
                  </div>
                </div>
                <Sparkles className="h-4 w-4 text-accent" />
              </div>
            )}

            {/* Divider if user has a voice */}
            {userVoice && (
              <div className="flex items-center gap-2 py-1">
                <div className="h-px flex-1 bg-border" />
                <span className="text-xs text-muted-foreground">or choose a preset</span>
                <div className="h-px flex-1 bg-border" />
              </div>
            )}

            {/* Preset voices */}
            <div className="grid gap-2 max-h-[240px] overflow-y-auto pr-1">
              {PRESET_VOICES.map((voice) => (
                <div
                  key={voice.id}
                  className={cn(
                    'flex items-center space-x-3 rounded-lg border p-3 cursor-pointer transition-colors',
                    selectedVoice === voice.id
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:border-primary/50'
                  )}
                  onClick={() => setSelectedVoice(voice.id)}
                >
                  <RadioGroupItem value={voice.id} id={voice.id} />
                  <div className="flex items-center gap-2 flex-1">
                    <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center">
                      <Bot className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <div>
                      <Label htmlFor={voice.id} className="font-medium cursor-pointer">
                        {voice.name}
                      </Label>
                      <p className="text-xs text-muted-foreground">{voice.description}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </RadioGroup>

          {/* Call preview */}
          <div className="rounded-lg bg-muted/50 p-3 text-sm">
            <p className="text-muted-foreground">
              AI will call as <span className="font-medium text-foreground">{getVoiceName()}</span> and
              identify as your AI assistant.
            </p>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isLoading}>
            Cancel
          </Button>
          <Button onClick={handleStartCall} disabled={isLoading} className="gap-2">
            <Phone className="h-4 w-4" />
            {isLoading ? 'Starting Call...' : 'Start AI Call'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { PRESET_VOICES };
