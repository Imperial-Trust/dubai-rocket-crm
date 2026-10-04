import { useEffect, useRef, useState } from 'react';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { Loader2, Play, Square } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';

export interface VoiceConfig { provider: string; model: string | null; voice: string | null; voiceId: string | null; style: string }

// Add new providers here.
export const PROVIDERS = [
  { id: 'openai', short: 'OAI', label: 'OpenAI', model: 'gpt-realtime', callingReady: true },
  { id: 'elevenlabs', short: 'EL', label: 'ElevenLabs', model: 'eleven_turbo_v2_5', callingReady: false },
];
export const STYLES = ['natural', 'warm', 'professional', 'confident', 'friendly', 'concise', 'calm', 'energetic'];

const cache: Record<string, { id: string; name: string }[]> = {};

export function VoiceSettingsPanel({ value, onChange }: { value: VoiceConfig; onChange: (v: VoiceConfig) => void }) {
  const [voices, setVoices] = useState<{ id: string; name: string }[]>(cache[value.provider] ?? []);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const prov = PROVIDERS.find((p) => p.id === value.provider) ?? PROVIDERS[0];

  useEffect(() => {
    let alive = true;
    if (cache[value.provider]) { setVoices(cache[value.provider]); return; }
    setLoading(true); setVoices([]);
    supabase.functions.invoke('ai-calling-voices', { body: { action: 'list', provider: value.provider } }).then(({ data, error }) => {
      if (!alive) return;
      setLoading(false);
      if (error || data?.error) { toast.error(data?.error ?? 'Could not load voices'); return; }
      cache[value.provider] = data.voices; setVoices(data.voices);
    });
    return () => { alive = false; };
  }, [value.provider]);

  useEffect(() => () => audio.current?.pause(), []);

  const selectedId = value.provider === 'openai' ? value.voice : value.voiceId;

  const preview = async () => {
    if (playing) { audio.current?.pause(); setPlaying(false); return; }
    if (!selectedId) return toast.error('Choose a voice first');
    setPlaying(true);
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-calling-voices`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session?.access_token}`, apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'preview', provider: value.provider, voice: selectedId, style: value.style }),
    });
    if (!res.ok) { setPlaying(false); return toast.error('Could not play the preview'); }
    const url = URL.createObjectURL(await res.blob());
    audio.current = new Audio(url);
    audio.current.onended = () => setPlaying(false);
    audio.current.play();
  };

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="font-medium">Adam's voice</div>
      <div className="space-y-1.5">
        <Label>AI Provider</Label>
        <div className="flex gap-2">
          {PROVIDERS.map((p) => (
            <button key={p.id} type="button" title={p.label}
              onClick={() => onChange({ ...value, provider: p.id, model: p.model, voice: null, voiceId: null })}
              className={cn('rounded-md border px-4 py-1.5 text-sm font-semibold transition-colors',
                value.provider === p.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted')}>
              {p.short}
            </button>
          ))}
        </div>
        {!prov.callingReady && (
          <p className="text-xs text-destructive">{prov.label} can be previewed, but campaign calls with it are not switched on yet. The campaign will pause with a message if started.</p>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Voice</Label>
          <div className="flex gap-2">
            <Select value={selectedId ?? ''} onValueChange={(id) => {
              const v = voices.find((x) => x.id === id);
              onChange(value.provider === 'openai' ? { ...value, voice: id, voiceId: null } : { ...value, voice: v?.name ?? id, voiceId: id });
            }}>
              <SelectTrigger><SelectValue placeholder={loading ? 'Loading…' : 'Choose a voice'} /></SelectTrigger>
              <SelectContent>{voices.map((v) => <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>)}</SelectContent>
            </Select>
            <Button type="button" variant="outline" size="icon" onClick={preview} title="Preview voice">
              {playing ? <Square className="h-4 w-4" /> : loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            </Button>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Speaking style</Label>
          <Select value={value.style} onValueChange={(s) => onChange({ ...value, style: s })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{STYLES.map((s) => <SelectItem key={s} value={s} className="capitalize">{s[0].toUpperCase() + s.slice(1)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
