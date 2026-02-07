import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Bot, Mic, User, ExternalLink, Sparkles, Check, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { PRESET_VOICES } from '@/components/leads/AIVoiceCallDialog';

interface VoiceSettingsProps {
  userId: string;
  currentVoiceId?: string | null;
  currentVoiceName?: string | null;
  onUpdate: () => void;
}

export function VoiceSettings({
  userId,
  currentVoiceId,
  currentVoiceName,
  onUpdate,
}: VoiceSettingsProps) {
  const [voiceType, setVoiceType] = useState<'preset' | 'custom'>(
    currentVoiceId && !PRESET_VOICES.find((v) => v.id === currentVoiceId) ? 'custom' : 'preset'
  );
  const [selectedPreset, setSelectedPreset] = useState(
    currentVoiceId && PRESET_VOICES.find((v) => v.id === currentVoiceId)
      ? currentVoiceId
      : PRESET_VOICES[0].id
  );
  const [customVoiceId, setCustomVoiceId] = useState(
    currentVoiceId && !PRESET_VOICES.find((v) => v.id === currentVoiceId) ? currentVoiceId : ''
  );
  const [customVoiceName, setCustomVoiceName] = useState(currentVoiceName || '');
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      let voiceId: string | null = null;
      let voiceName: string | null = null;

      if (voiceType === 'preset') {
        const preset = PRESET_VOICES.find((v) => v.id === selectedPreset);
        voiceId = selectedPreset;
        voiceName = preset?.name || null;
      } else if (customVoiceId.trim()) {
        voiceId = customVoiceId.trim();
        voiceName = customVoiceName.trim() || 'My AI Voice';
      }

      const { error } = await supabase
        .from('profiles')
        .update({
          elevenlabs_voice_id: voiceId,
          elevenlabs_voice_name: voiceName,
        })
        .eq('id', userId);

      if (error) throw error;

      toast.success('Voice settings saved');
      onUpdate();
    } catch (error) {
      console.error('Error saving voice settings:', error);
      toast.error('Failed to save voice settings');
    } finally {
      setIsSaving(false);
    }
  };

  const hasChanges = () => {
    if (voiceType === 'preset') {
      return selectedPreset !== currentVoiceId;
    }
    return customVoiceId !== currentVoiceId || customVoiceName !== currentVoiceName;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mic className="h-5 w-5" />
          AI Voice Settings
        </CardTitle>
        <CardDescription>
          Choose which voice the AI uses when making calls on your behalf
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Voice Type Selection */}
        <div className="space-y-3">
          <Label>Default AI Voice</Label>
          <RadioGroup
            value={voiceType}
            onValueChange={(v) => setVoiceType(v as 'preset' | 'custom')}
            className="space-y-2"
          >
            <div
              className={cn(
                'flex items-center space-x-3 rounded-lg border p-3 cursor-pointer transition-colors',
                voiceType === 'preset' ? 'border-primary bg-primary/5' : 'border-border'
              )}
              onClick={() => setVoiceType('preset')}
            >
              <RadioGroupItem value="preset" id="preset" />
              <Bot className="h-5 w-5 text-muted-foreground" />
              <div className="flex-1">
                <Label htmlFor="preset" className="cursor-pointer font-medium">
                  Preset Voice
                </Label>
                <p className="text-xs text-muted-foreground">Professional AI voices (recommended)</p>
              </div>
            </div>

            <div
              className={cn(
                'flex items-center space-x-3 rounded-lg border p-3 cursor-pointer transition-colors',
                voiceType === 'custom' ? 'border-primary bg-primary/5' : 'border-border'
              )}
              onClick={() => setVoiceType('custom')}
            >
              <RadioGroupItem value="custom" id="custom" />
              <User className="h-5 w-5 text-muted-foreground" />
              <div className="flex-1">
                <Label htmlFor="custom" className="cursor-pointer font-medium">
                  My Voice Clone
                </Label>
                <p className="text-xs text-muted-foreground">Use your personal voice clone</p>
              </div>
              <Sparkles className="h-4 w-4 text-accent" />
            </div>
          </RadioGroup>
        </div>

        {/* Preset Voice Selection */}
        {voiceType === 'preset' && (
          <div className="space-y-3">
            <Label>Select Preset Voice</Label>
            <div className="grid gap-2">
              {PRESET_VOICES.map((voice) => (
                <div
                  key={voice.id}
                  className={cn(
                    'flex items-center gap-3 rounded-lg border p-3 cursor-pointer transition-colors',
                    selectedPreset === voice.id
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:border-primary/50'
                  )}
                  onClick={() => setSelectedPreset(voice.id)}
                >
                  <div
                    className={cn(
                      'h-4 w-4 rounded-full border-2 flex items-center justify-center',
                      selectedPreset === voice.id ? 'border-primary' : 'border-muted-foreground'
                    )}
                  >
                    {selectedPreset === voice.id && (
                      <div className="h-2 w-2 rounded-full bg-primary" />
                    )}
                  </div>
                  <div className="flex-1">
                    <p className="font-medium">{voice.name}</p>
                    <p className="text-xs text-muted-foreground">{voice.description}</p>
                  </div>
                  {selectedPreset === voice.id && currentVoiceId === voice.id && (
                    <Check className="h-4 w-4 text-success" />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Custom Voice Clone */}
        {voiceType === 'custom' && (
          <div className="space-y-4">
            <div className="rounded-lg bg-accent/10 border border-accent/30 p-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="h-5 w-5 text-accent mt-0.5" />
                <div className="space-y-2">
                  <p className="text-sm font-medium">Create Your Voice Clone</p>
                  <p className="text-xs text-muted-foreground">
                    Clone your voice in ElevenLabs, then paste the Voice ID below. Your clone will be
                    used for all AI calls.
                  </p>
                  <Button variant="outline" size="sm" className="gap-2" asChild>
                    <a
                      href="https://elevenlabs.io/voice-lab"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Open ElevenLabs Voice Lab
                    </a>
                  </Button>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="voiceName">Voice Name</Label>
              <Input
                id="voiceName"
                placeholder="e.g., My AI Voice"
                value={customVoiceName}
                onChange={(e) => setCustomVoiceName(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="voiceId">ElevenLabs Voice ID</Label>
              <Input
                id="voiceId"
                placeholder="Paste your voice ID here"
                value={customVoiceId}
                onChange={(e) => setCustomVoiceId(e.target.value)}
                className="font-mono text-sm"
              />
              <p className="text-xs text-muted-foreground">
                Find this in ElevenLabs → Voice Lab → Your Voice → Voice ID
              </p>
            </div>
          </div>
        )}

        {/* Save Button */}
        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={isSaving || !hasChanges()}>
            {isSaving ? 'Saving...' : 'Save Voice Settings'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
