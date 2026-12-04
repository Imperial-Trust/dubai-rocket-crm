import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowRight, CheckCircle2, Clock3, Phone, PhoneMissed, RefreshCw, AlertTriangle } from 'lucide-react';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LiveCallCard, type LiveInteraction } from './LiveCallCard';
import { previewCallQueue, isLiveInteraction, queueWait, type AttemptForCaps } from './callMonitorQueue';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/repoClient';
import { useCallingPolicy } from '@/hooks/useCallingPolicy';
import type { CallCampaign, CampaignContact } from './campaignConfig';
import { normalizePhone } from './campaignConfig';

export interface MonitorAttempt {
  id: string; contact_id: string; state?: string; interaction_id?: string | null;
  outcome: string | null; duration_seconds: number | null; started_at: string;
  ended_at?: string | null; phone_number?: string | null; error?: string | null;
}

const phoneLabel = (value: string) => value && /^\+?[\d\s()-]+$/.test(value) ? `+${normalizePhone(value)}` : value;
const duration = (s: number | null) => s ? `${Math.floor(s / 60)}m ${s % 60}s` : '—';
const connected = (a: MonitorAttempt) => a.outcome === 'answered' || (a.outcome === 'completed' && (a.duration_seconds ?? 0) > 0);
const dubaiTime = (value: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value));

export function CampaignCallMonitor({ campaign, contacts, attempts, live, updatedAt, onRefresh, onOpen }: {
  campaign: CallCampaign; contacts: CampaignContact[]; attempts: MonitorAttempt[];
  live: LiveInteraction[]; updatedAt: number | null; onRefresh: () => void; onOpen: (id: string) => void;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const contactMap = useMemo(() => new Map(contacts.map(c => [c.id, c])), [contacts]);
  const active = live.filter(isLiveInteraction);
  const activeIds = new Set(active.map(i => i.id));
  // Every attempt the engine still treats as open stays visible, even if the call record already ended.
  const activeAttempts = attempts.filter(a => a.state === 'in_progress');
  const recent = attempts.filter(a => a.state !== 'in_progress').slice(0, 30);
  const queue = useMemo(() => previewCallQueue(contacts, campaign, now), [contacts, campaign, now]);
  const pending = contacts.filter(c => c.status === 'pending' && !c.do_not_contact).length;
  // Calling policy in the preview: the worker skips a candidate outside its local calling hours,
  // weekdays, blocked periods or dates, or once its number hit the per-day or per-week cap.
  const policy = useCallingPolicy();
  const phones = queue.map(c => c.phone_normalized).filter(Boolean);
  const capAttempts = useQuery({
    queryKey: ['queue-cap-attempts', phones.join(',')],
    enabled: phones.length > 0 && !!policy.data,
    staleTime: 60_000,
    queryFn: async (): Promise<AttemptForCaps[]> => {
      // Caps count calls to the number from every campaign, so read beyond this campaign's attempts.
      const { data, error } = await supabase.from('campaign_call_attempts')
        .select('phone_normalized, started_at, outcome')
        .in('phone_normalized', phones)
        .gte('started_at', new Date(Date.now() - 8 * 86400_000).toISOString());
      if (error) throw error;
      return (data ?? []).flatMap((a) => (a.phone_normalized ? [{ phone_normalized: a.phone_normalized, started_at: a.started_at, outcome: a.outcome }] : []));
    },
  });
  const minute = Math.floor(now / 30_000);
  const waits = useMemo(
    () => new Map(queue.map(c => [c.id, queueWait(c, policy.data as never, capAttempts.data ?? [], new Date())])),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-check every 30 s, not every tick
    [queue, policy.data, capAttempts.data, minute],
  );
  const firstReady = queue.find(c => !waits.get(c.id));
  const firstWait = queue.length && !firstReady ? waits.get(queue[0].id) : null;
  const answered = attempts.filter(connected).length;
  const session = campaign as CallCampaign & { session_call_limit?: number | null; session_calls_made?: number; backend_error?: string | null };
  const latest = attempts[0];
  const lastTime = latest ? Math.max(new Date(latest.started_at).getTime(), latest.ended_at ? new Date(latest.ended_at).getTime() : 0) : 0;
  const wait = lastTime ? Math.max(0, Math.ceil((lastTime + campaign.wait_seconds * 1000 - now) / 1000)) : 0;
  const state = activeAttempts.length || active.length ? 'Calls in progress' : campaign.status === 'running' ? session.backend_error ? 'Attention needed' : wait > 0 ? 'Between calls' : 'Waiting for next call' : campaign.status === 'paused' ? 'Campaign paused' : campaign.status === 'completed' ? 'Campaign stopped' : 'Ready to start';
  // Plain-language headline: who Adam is on the phone with right now, or who is next.
  const first = activeAttempts[0];
  const firstInter = first ? live.find(i => i.id === first.interaction_id) : active[0];
  const firstName = first ? (contactMap.get(first.contact_id)?.full_name || first.phone_number || 'contact') : (firstInter?.metadata?.lead_name || 'contact');
  const ts = String(firstInter?.metadata?.twilio_status || '');
  const onCall = ['in-progress', 'answered', 'in_progress'].includes(ts) || firstInter?.status === 'completed';
  const extra = Math.max(activeAttempts.length, active.length) - 1;
  const nextName = firstReady?.full_name || firstReady?.phone;
  const headline = first || firstInter
    ? `${onCall ? 'On call with' : 'Calling'}: ${firstName}${extra > 0 ? ` +${extra} more` : ''}`
    : campaign.status === 'running' && nextName ? `Next: ${nextName}${wait > 0 ? ` in ${wait}s` : ''}`
    : campaign.status === 'running' && firstWait ? `Waiting: ${firstWait.message}` : state;

  return <section aria-label="Live call monitor" className="border-y border-primary/25 bg-card">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md ${first || firstInter ? 'bg-success/15 text-success' : 'bg-primary/10 text-primary'}`}>{first || firstInter ? <Phone className="h-5 w-5 motion-safe:animate-pulse" /> : <Activity className="h-5 w-5" />}</div>
        <div className="min-w-0"><p className="text-xs font-medium uppercase text-muted-foreground">Call monitor</p><h2 className="truncate text-lg font-semibold">{headline}</h2><p className="flex items-center gap-2 text-xs text-muted-foreground"><span className={`h-1.5 w-1.5 rounded-full ${campaign.status === 'running' ? 'bg-success motion-safe:animate-pulse' : 'bg-muted-foreground'}`} />{state}{!(first || firstInter) && campaign.status !== 'running' && nextName ? ` · Next up: ${nextName}` : ''}</p></div>
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground"><span>{updatedAt ? `Updated ${format(new Date(updatedAt), 'HH:mm:ss')}` : 'Updating…'}</span><Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Refresh call monitor" title="Refresh call monitor" onClick={onRefresh}><RefreshCw className="h-4 w-4" /></Button></div>
    </div>
    <div className="grid grid-cols-2 divide-x border-b sm:grid-cols-4">
      {[['On the line', activeAttempts.length || active.length], ['Waiting', pending], ['Connected calls', answered], ['Session', session.session_call_limit ? `${session.session_calls_made ?? 0} / ${session.session_call_limit}` : 'No limit']].map(([label, count]) => <div key={label} className="px-4 py-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-lg font-semibold tabular-nums">{count}</p></div>)}
    </div>
    <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-3 p-4">
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase"><Phone className="h-3.5 w-3.5 text-primary" />Calling now<Badge variant="outline" className="tabular-nums">{activeAttempts.length || active.length}</Badge></h3>
        <div className="max-h-[400px] space-y-3 overflow-y-auto">
          {active.map(inter => {
            const attempt = attempts.find(a => a.interaction_id === inter.id);
            const contact = contactMap.get(attempt?.contact_id ?? inter.metadata?.campaign_contact_id);
            const stale = now - new Date(inter.created_at).getTime() > 180000;
            return <div key={inter.id} className="space-y-2">
              <LiveCallCard inter={inter} name={contact?.full_name || contact?.phone || inter.metadata?.lead_name || 'Unknown contact'} phone={phoneLabel(attempt?.phone_number || inter.metadata?.to_number || contact?.phone || '')} property={Object.values(contact?.property ?? {}).filter(Boolean).join(' · ')} campaign={campaign.name} provider={campaign.ai_provider === 'elevenlabs' ? 'ElevenLabs' : 'OpenAI'} onOpen={contact ? () => onOpen(contact.id) : undefined} onChanged={onRefresh} />
              {stale && <p className="flex items-start gap-2 text-xs text-warning"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />Call still marked active after 3 minutes. Final status may be delayed; this does not confirm the line is still connected.</p>}
            </div>;
          })}
          {activeAttempts.filter(a => !a.interaction_id || !activeIds.has(a.interaction_id)).map(a => <div key={a.id} className="border-s-2 border-warning bg-warning/5 p-3 text-sm"><p className="font-medium">{contactMap.get(a.contact_id)?.full_name || a.phone_number || 'Call initiated'}</p><p className="text-xs text-muted-foreground">{a.interaction_id ? `Call ending · started ${format(new Date(a.started_at), 'HH:mm')} · saving result` : 'Waiting for call status'}</p></div>)}
          {!active.length && !activeAttempts.length && <div className="flex min-h-24 items-center gap-3 bg-muted/30 px-4 py-5"><Phone className="h-5 w-5 text-muted-foreground" /><div><p className="text-sm font-medium">No active calls</p><p className="mt-1 text-xs text-muted-foreground">{campaign.status === 'running' && wait > 0 ? `Next call eligible in ${wait}s` : state}</p></div></div>}
        </div>
        <div className="flex items-center justify-between border-t pt-3"><h3 className="text-xs font-semibold uppercase">Recent calls</h3><span className="text-xs text-muted-foreground">Dubai time · {recent.length}</span></div>
        <div className="max-h-64 overflow-y-auto" aria-label="Recent call results">
          {!recent.length && <p className="py-4 text-sm text-muted-foreground">No completed calls yet.</p>}
          {recent.map(a => {
            const c = contactMap.get(a.contact_id);
            const responded = connected(a);
            const failed = ['failed', 'failed_to_start', 'busy', 'canceled'].includes(a.outcome ?? a.state ?? '');
            const outcome = responded ? 'Connected' : a.outcome === 'unknown' ? 'Ended · result unknown' : a.outcome ? a.outcome.replace(/_/g, ' ') : a.state === 'completed' ? 'Ended · outcome pending' : 'Result pending';
            return <Button key={a.id} variant="ghost" className="h-auto w-full justify-start gap-3 rounded-none border-b px-1 py-3 text-start" onClick={() => onOpen(a.contact_id)}>
              {responded ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" /> : <PhoneMissed className={`h-4 w-4 shrink-0 ${failed ? 'text-destructive' : 'text-muted-foreground'}`} />}
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{c?.full_name || c?.phone || 'Unknown contact'}</span><span className="block truncate text-xs font-normal text-muted-foreground">{phoneLabel(a.phone_number || c?.phone || '—')} · {dubaiTime(a.started_at)}</span>{a.error && <span className="block whitespace-normal break-words text-xs font-normal text-destructive">{a.error}</span>}</span>
              <span className="max-w-[45%] shrink-0 text-end"><span className={`block whitespace-normal text-xs capitalize ${responded ? 'text-success' : failed ? 'text-destructive' : 'text-muted-foreground'}`}>{outcome}</span><span className="block text-xs font-normal text-muted-foreground">{duration(a.duration_seconds)}</span></span>
            </Button>;
          })}
        </div>
      </div>
      <div className="min-w-0 border-t bg-muted/20 p-4 lg:border-l lg:border-t-0">
        <div className="flex items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-xs font-semibold uppercase"><ArrowRight className="h-3.5 w-3.5 text-primary" />Queue preview</h3><Badge variant="outline">{campaign.status === 'running' ? 'Up next' : 'On resume'}</Badge></div>
        <p className="mt-2 text-xs text-muted-foreground">Current candidates · checked against the calling policy (hours, days, blocked times, daily and weekly limits){policy.data ? '' : ' when you can read it'}. Staff test numbers bypass these and are not marked.</p>
        <ol className="mt-3 divide-y">
          {queue.map((c, index) => <li key={c.id}><Button variant="ghost" className="h-auto w-full justify-start gap-3 rounded-none px-0 py-3 text-start" onClick={() => onOpen(c.id)}><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-primary/20 text-xs tabular-nums text-primary">{String(index + 1).padStart(2, '0')}</span><span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.full_name || c.phone}</span><span className="block truncate text-xs font-normal text-muted-foreground">{phoneLabel(c.phone)} · {c.attempts === 0 ? 'First attempt' : `Retry ${c.attempts + 1}`}</span>{waits.get(c.id) && <span className="mt-0.5 flex items-start gap-1 whitespace-normal text-xs font-normal text-warning"><Clock3 className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />Waiting: {waits.get(c.id)!.message}</span>}</span><ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /></Button></li>)}
        </ol>
        {!queue.length && <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Clock3 className="h-4 w-4 shrink-0" />{pending ? 'Waiting for retry eligibility' : 'No contacts waiting'}</div>}
        <div className="mt-3 border-t pt-3 text-xs text-muted-foreground"><p>{campaign.concurrency} simultaneous {campaign.concurrency === 1 ? 'call' : 'calls'} · {campaign.wait_seconds}s between calls</p><p className="mt-1">New contacts first, then eligible retries</p></div>
      </div>
    </div>
  </section>;
}