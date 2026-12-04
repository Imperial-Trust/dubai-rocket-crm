import { supabase } from '@/integrations/supabase/client';
import { useState, useRef } from 'react';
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
import { Phone, Bot, User, Sparkles, Play, Square, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

// ElevenLabs preset voices - Bella replaces Laura
const PRESET_VOICES = [
  { id: 'nPczCjzI2devNBz1zQrb', name: 'Brian', description: 'Professional male voice' },
  { id: 'wrxvN1LZJIfL3HHvffqe', name: 'Bella', description: 'Warm female voice' },
  { id: 'JBFqnCBsd6RMkjVDRZzb', name: 'George', description: 'Authoritative male voice' },
  { id: 'onwK4e9ZLuTAKqWW03F9', name: 'Daniel', description: 'Friendly male voice' },
  { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Sarah', description: 'Clear female voice' },
  { id: 'XrExE9yKIg1WjnnlVkGX', name: 'Matilda', description: 'Natural female voice' },
] as const;

// Sample text for voice preview
const SAMPLE_TEXT = "Hello, I'm calling on behalf of Imperial Trust Real Estate. How may I assist you today?";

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
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [loadingVoiceId, setLoadingVoiceId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const handleStartCall = () => {
    const preset = PRESET_VOICES.find((v) => v.id === selectedVoice);
    const voiceName = preset?.name || userVoice?.name || 'Custom Voice';
    onStartCall(selectedVoice, voiceName);
  };

  const getVoiceName = () => {
    if (selectedVoice === userVoice?.id) return userVoice.name;
    return PRESET_VOICES.find((v) => v.id === selectedVoice)?.name || 'Unknown';
  };

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingVoiceId(null);
  };

  const playVoiceSample = async (voiceId: string, e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent selecting the voice when clicking play
    
    // If this voice is already playing, stop it
    if (playingVoiceId === voiceId) {
      stopAudio();
      return;
    }

    // Stop any currently playing audio
    stopAudio();
    
    setLoadingVoiceId(voiceId);
    
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/elevenlabs-tts-preview`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
            'Authorization': `Bearer ${session?.access_token ?? ''}`,
          },
          body: JSON.stringify({ 
            text: SAMPLE_TEXT,
            voiceId 
          }),
        }
      );

      if (!response.ok) {
        throw new Error('Failed to generate voice sample');
      }

      const audioBlob = await response.blob();
      const audioUrl = URL.createObjectURL(audioBlob);
      
      const audio = new Audio(audioUrl);
      audioRef.current = audio;
      
      audio.onended = () => {
        setPlayingVoiceId(null);
        URL.revokeObjectURL(audioUrl);
      };
      
      audio.onerror = () => {
        setPlayingVoiceId(null);
        toast.error('Failed to play voice sample');
      };
      
      setPlayingVoiceId(voiceId);
      await audio.play();
    } catch (error) {
      console.error('Error playing voice sample:', error);
      toast.error('Failed to load voice sample');
    } finally {
      setLoadingVoiceId(null);
    }
  };

  // Cleanup audio when dialog closes
  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      stopAudio();
    }
    onOpenChange(newOpen);
  };

  const renderPlayButton = (voiceId: string) => {
    const isPlaying = playingVoiceId === voiceId;
    const isLoading = loadingVoiceId === voiceId;

    return (
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 shrink-0"
        onClick={(e) => playVoiceSample(voiceId, e)}
        disabled={isLoading}
      >
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : isPlaying ? (
          <Square className="h-3 w-3 fill-current" />
        ) : (
          <Play className="h-4 w-4" />
        )}
      </Button>
    );
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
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
                {renderPlayButton(userVoice.id)}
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
            <div className="grid gap-2 max-h-[240px] overflow-y-auto pe-1">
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
                  {renderPlayButton(voice.id)}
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
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={isLoading}>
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
