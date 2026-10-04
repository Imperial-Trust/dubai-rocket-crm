import { useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { supabase } from '@/integrations/supabase/client';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { toast } from 'sonner';
import { PhoneOff, Hand, Loader2, Headphones } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

export interface LiveInteraction { id: string; status: string; created_at: string; metadata: any }

export function liveStatusLabel(i: LiveInteraction) {
  const m = i.metadata ?? {};
  if (['completed'].includes(i.status)) return 'Completed';
  if (['failed', 'busy', 'no_answer', 'canceled'].includes(i.status)) return 'Failed';
  if (m.end_request || m.live_state === 'ending') return 'Ending';
  if (m.live_state === 'ai_speaking') return 'AI Speaking';
  if (m.live_state === 'customer_speaking') return 'Customer Speaking';
  if (m.live_state === 'connected' || m.live_state === 'listening' || m.twilio_status === 'in-progress' || m.twilio_status === 'answered') return 'Connected';
  if (m.twilio_status === 'ringing') return 'Ringing';
  return 'Dialing';
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function LiveCallCard({ inter, name, phone, property, campaign, provider, onOpen, onChanged }: {
  inter: LiveInteraction; name: string; phone: string; property: string; campaign: string; provider: string;
  onOpen?: () => void; onChanged: () => void;
}) {
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmNow, setConfirmNow] = useState(false);
  const [listenOpen, setListenOpen] = useState(false);
  const [listenPhone, setListenPhone] = useState(() => localStorage.getItem('listen_phone') ?? '');
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const m = inter.metadata ?? {};
  const answeredAt = m.live_state_at && m.live_state ? null : null;
  const secs = Math.max(0, Math.floor((now - new Date(inter.created_at).getTime()) / 1000));
  const status = liveStatusLabel(inter);

  const control = async (action: 'graceful' | 'now') => {
    setBusy(action);
    const { data, error } = await supabase.functions.invoke('ai-call-control', { body: { interaction_id: inter.id, action } });
    setBusy(null);
    if (error) {
      const msg = error instanceof FunctionsHttpError ? (await error.context.json().catch(() => ({})))?.error : error.message;
      return toast.error(msg || 'Could not end the call');
    }
    toast.success(action === 'graceful' ? `Adam will wrap up now (call ends within ${data?.timeout_seconds ?? 30}s at the latest)` : 'Call ended');
    onChanged();
  };
  void answeredAt;

  const listen = async () => {
    setListenOpen(false); setBusy('listen');
    if (listenPhone) localStorage.setItem('listen_phone', listenPhone);
    const { data, error } = await supabase.functions.invoke('ai-call-listen', { body: { interaction_id: inter.id, phone: listenPhone || null } });
    setBusy(null);
    if (error) {
      const msg = error instanceof FunctionsHttpError ? (await error.context.json().catch(() => ({})))?.error : error.message;
      return toast.error(msg || 'Could not start listening');
    }
    toast.success(`Ringing ${data?.ringing ?? 'your phone'} — answer to listen. You are muted.`);
  };

  return (
    <Card className="border-primary/40">
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <button className="text-left text-lg font-semibold hover:underline" onClick={onOpen}>{name}</button>
            <p className="text-sm text-muted-foreground">{phone}{property && ` · ${property}`}</p>
          </div>
          <div className="text-right">
            <Badge className="gap-1"><span className="h-2 w-2 animate-pulse rounded-full bg-primary-foreground" />{status}</Badge>
            <p className="mt-1 font-mono text-xl">{fmt(secs)}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div><p className="text-muted-foreground">Campaign</p>{campaign}</div>
          <div><p className="text-muted-foreground">AI provider</p>{provider}</div>
          <div><p className="text-muted-foreground">Voice</p><span className="capitalize">{m.voice || 'marin'}</span></div>
          <div><p className="text-muted-foreground">Call SID</p><span className="break-all font-mono">{m.twilio_call_sid || '—'}</span></div>
          <div><p className="text-muted-foreground">Current time</p>{new Date(now).toLocaleTimeString()}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!!busy || !!m.end_request} onClick={() => control('graceful')}>
            {busy === 'graceful' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Hand className="mr-1 h-4 w-4" />}
            {m.end_request ? 'Wrapping up…' : 'End Gracefully'}
          </Button>
          <Button variant="destructive" disabled={!!busy} onClick={() => setConfirmNow(true)}>
            {busy === 'now' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <PhoneOff className="mr-1 h-4 w-4" />}End Now
          </Button>
          <Button variant="secondary" disabled={!!busy || !m.ai_leg_requested} onClick={() => setListenOpen(true)} title={m.ai_leg_requested ? '' : 'Available once the owner answers'}>
            {busy === 'listen' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Headphones className="mr-1 h-4 w-4" />}Listen on my phone
          </Button>
        </div>
      </CardContent>
      <Dialog open={listenOpen} onOpenChange={setListenOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Listen in on this call</DialogTitle>
            <DialogDescription>We'll ring this mobile. When you answer you'll hear Adam and {name} live. You're muted, so they can't hear you. Hang up any time.</DialogDescription>
          </DialogHeader>
          <Input placeholder="Your mobile, e.g. +971 58 123 4567 (blank = profile number)" value={listenPhone} onChange={(e) => setListenPhone(e.target.value)} />
          <DialogFooter><Button onClick={listen}><Headphones className="mr-1 h-4 w-4" />Ring me</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={confirmNow} onOpenChange={setConfirmNow}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hang up immediately?</AlertDialogTitle>
            <AlertDialogDescription>The call to {name} will be cut off straight away, without Adam saying goodbye.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => control('now')}>End Now</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
