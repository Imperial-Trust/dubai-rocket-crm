import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Check, Loader2, Play } from 'lucide-react';
import { differenceInCalendarDays } from 'date-fns';
import { toast } from 'sonner';

interface Props {
  attempt: { id: string; recording_url: string | null; recording_sid?: string | null; recording_expires_at?: string | null; recording_saved?: boolean; recording_deleted_at?: string | null };
  onChanged: () => void;
}

const fnUrl = `https://${import.meta.env.VITE_SUPABASE_PROJECT_ID}.supabase.co/functions/v1/ai-call-recording`;

async function call(attemptId: string, action: string) {
  const { data } = await supabase.auth.getSession();
  return fetch(fnUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}`, 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
    body: JSON.stringify({ attempt_id: attemptId, action }),
  });
}

export function retentionText(expiresAt?: string | null) {
  if (!expiresAt) return null;
  const d = differenceInCalendarDays(new Date(expiresAt), new Date());
  if (d <= 0) return 'Audio scheduled for deletion today';
  if (d === 1) return 'Audio will be deleted tomorrow';
  if (d >= 4) return 'Audio will be automatically deleted in 4 days unless saved.';
  return `Audio will be deleted in ${d} days`;
}

export function CallRecording({ attempt, onChanged }: Props) {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rate, setRate] = useState(1);
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  useEffect(() => { setSrc(null); }, [attempt.id]);
  useEffect(() => { if (audio.current) audio.current.playbackRate = rate; }, [rate, src]);

  if (attempt.recording_deleted_at) return <p className="text-sm text-muted-foreground">Audio was automatically deleted. Transcript and summary are kept.</p>;
  if (!attempt.recording_url && !attempt.recording_sid) return <p className="text-sm text-muted-foreground">No recording for this call.</p>;

  const load = async () => {
    setLoading(true);
    const r = await call(attempt.id, 'audio');
    setLoading(false);
    if (!r.ok) { const e = await r.json().catch(() => ({})); toast.error(e.error ?? 'Could not load recording'); return; }
    setSrc(URL.createObjectURL(await r.blob()));
  };
  const toggleSave = async () => {
    setSaving(true);
    const r = await call(attempt.id, attempt.recording_saved ? 'unsave' : 'save');
    setSaving(false);
    if (!r.ok) { const e = await r.json().catch(() => ({})); toast.error(e.error ?? 'Could not update recording'); return; }
    onChanged();
  };

  return (
    <div className="space-y-2 rounded border p-3">
      <p className="text-xs text-muted-foreground">Recording</p>
      {src ? (
        <div className="flex items-center gap-2">
          <audio ref={audio} src={src} controls autoPlay className="h-9 w-full" />
          <Button size="sm" variant="outline" onClick={() => setRate(rate >= 2 ? 1 : rate + 0.5)}>{rate}x</Button>
        </div>
      ) : (
        <Button size="sm" variant="outline" onClick={load} disabled={loading}>
          {loading ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Play className="mr-1 h-4 w-4" />}Play recording
        </Button>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {attempt.recording_saved
          ? <span className="flex items-center gap-1 text-sm text-primary"><Check className="h-4 w-4" />Recording Saved</span>
          : <span className="text-xs text-muted-foreground">{retentionText(attempt.recording_expires_at) ?? 'Audio will be automatically deleted in 4 days unless saved.'}</span>}
        <Button size="sm" variant={attempt.recording_saved ? 'ghost' : 'default'} onClick={toggleSave} disabled={saving}>
          {attempt.recording_saved ? 'Unsave' : 'Save Recording'}
        </Button>
      </div>
    </div>
  );
}
