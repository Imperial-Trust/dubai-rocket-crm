import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVisibleInterval } from '@/hooks/useVisibleInterval';
import { useRealtimeTable } from '@/hooks/useRealtimeTable';
import { applyKeyedChanges, applyRowChange, applyRowChanges, asUpdates, byNewestAttempt, incompleteIds, inFilter, type RowChange } from '@/lib/realtimeMerge';
import { useNavigate, useParams } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { format } from 'date-fns';
import { ArrowLeft, Loader2, Pencil } from 'lucide-react';
import { ContactPhoneDialog } from '@/components/campaigns/ContactPhoneDialog';
import { CallCampaign, CampaignContact, RESULTS } from '@/components/campaigns/campaignConfig';
import { LiveCallCard, liveStatusLabel } from '@/components/campaigns/LiveCallCard';
import { CallRecording } from '@/components/campaigns/CallRecording';

const mmss = (t: number) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
const INTEL: [string, string][] = [['call_outcome','Call outcome'],['interest','Interested?'],['role','Seller / Buyer'],['property','Property'],['unit_or_plot','Unit / Plot'],['current_asking_price','Current asking price'],['price_expectation','Price expectation'],['motivation','Motivation'],['timeline','Timeline'],['existing_broker','Existing broker'],['exclusivity','Exclusive?'],['objections','Objections'],['whatsapp_requested','WhatsApp requested'],['callback_requested','Callback requested'],['follow_up_date','Follow-up date'],['do_not_call_request','Do Not Call request'],['recommended_next_action','Recommended next action'],['lead_temperature','Lead temperature'],['call_quality','Call quality'],['important_notes','Important notes']];
const intelVal = (v: unknown) => typeof v === 'boolean' ? (v ? 'Yes' : 'No') : (v as string) || null;

interface Attempt { id: string; interaction_id: string | null; call_sid: string | null; state: string; outcome: string | null; duration_seconds: number | null; summary: string | null; recording_url: string | null; error: string | null; started_at: string; ended_at: string | null; recording_sid?: string | null; recording_expires_at?: string | null; recording_saved?: boolean; recording_saved_at?: string | null; recording_deleted_at?: string | null; ai_summary?: any }

/** Reads the interactions and AI call results of these calls, keyed by interaction id. */
async function fetchCalls(ids: string[]) {
  if (!ids.length) return { inters: {} as Record<string, any>, results: {} as Record<string, any> };
  const [ir, rr] = await Promise.all([
    supabase.from('ai_channel_interactions').select('*').in('id', ids),
    supabase.from('ai_call_results').select('*').in('interaction_id', ids),
  ]);
  return {
    inters: Object.fromEntries((ir.data ?? []).map((x: any) => [x.id, x])) as Record<string, any>,
    results: Object.fromEntries((rr.data ?? []).map((x: any) => [x.interaction_id, x])) as Record<string, any>,
  };
}

const label = (k: string) => k.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const fmtDur = (s: number | null) => (s ? `${Math.floor(s / 60)}m ${s % 60}s` : '—');
const Field = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex justify-between gap-3 border-b py-1.5 text-sm last:border-0"><span className="text-muted-foreground">{k}</span><span className="text-end">{v || '—'}</span></div>
);

export default function AICallingContact() {
  const { id, contactId } = useParams<{ id: string; contactId: string }>();
  const navigate = useNavigate();
  const [camp, setCamp] = useState<CallCampaign | null>(null);
  const [contact, setContact] = useState<CampaignContact | null>(null);
  const [lead, setLead] = useState<any>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [inters, setInters] = useState<Record<string, any>>({});
  const [results, setResults] = useState<Record<string, any>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);
  const [loading, setLoading] = useState(true);
  const [phoneOpen, setPhoneOpen] = useState(false);
  // Interactions already read once, so live updates only read new calls.
  const fetchedInteractions = useRef(new Set<string>());

  const load = useCallback(async () => {
    if (!id || !contactId) return;
    const [c, ct, at] = await Promise.all([
      supabase.from('call_campaigns').select('*').eq('id', id).maybeSingle(),
      supabase.from('campaign_contacts').select('*').eq('id', contactId).maybeSingle(),
      supabase.from('campaign_call_attempts').select('*').eq('contact_id', contactId).order('started_at', { ascending: false }),
    ]);
    const list = (at.data ?? []) as Attempt[];
    const ids = list.map((a) => a.interaction_id).filter(Boolean) as string[];
    const calls = await fetchCalls(ids);
    ids.forEach((x) => fetchedInteractions.current.add(x));
    const leadId = (ct.data as any)?.lead_id;
    const leadRow = leadId ? (await supabase.from('leads').select('*').eq('id', leadId).maybeSingle()).data : null;
    // Set everything together, so the effects below don't read the same rows again.
    setCamp(c.data as any); setContact(ct.data as any); setAttempts(list);
    setInters(calls.inters); setResults(calls.results);
    setLead(leadRow);
    setLoading(false);
  }, [id, contactId]);

  const hasLive = attempts.some((a) => a.state === 'in_progress');
  useEffect(() => { load(); }, [load]);

  // Live updates: patch the rows that changed instead of reloading the contact.
  useRealtimeTable<CallCampaign>({
    table: 'call_campaigns', filter: id ? `id=eq.${id}` : null, requireFilter: true, onResync: load,
    onChanges: (ch) => setCamp((prev) => applyRowChange(prev, ch)),
  });
  useRealtimeTable<CampaignContact>({
    table: 'campaign_contacts', filter: contactId ? `id=eq.${contactId}` : null, requireFilter: true, onResync: load,
    onChanges: async (ch) => {
      setContact((prev) => applyRowChange(prev, ch));
      if (!incompleteIds(ch).length || !contactId) return;
      const { data } = await supabase.from('campaign_contacts').select('*').eq('id', contactId).maybeSingle();
      if (data) setContact(data as unknown as CampaignContact);
    },
  });
  useRealtimeTable<Attempt>({
    table: 'campaign_call_attempts', filter: contactId ? `contact_id=eq.${contactId}` : null, requireFilter: true, onResync: load,
    onChanges: async (ch) => {
      setAttempts((prev) => applyRowChanges(prev, ch, { sort: byNewestAttempt }));
      const ids = incompleteIds(ch);
      if (!ids.length) return;
      const { data } = await supabase.from('campaign_call_attempts').select('*').in('id', ids);
      setAttempts((prev) => applyRowChanges(prev, asUpdates((data ?? []) as Attempt[]), { sort: byNewestAttempt }));
    },
  });
  const interactionIds = useMemo(() => attempts.map((a) => a.interaction_id).filter(Boolean) as string[], [attempts]);
  useRealtimeTable<Record<string, any>>({
    table: 'ai_channel_interactions', event: 'UPDATE', filter: inFilter('id', interactionIds), requireFilter: true, onResync: load,
    onChanges: async (ch) => {
      setInters((prev) => applyKeyedChanges(prev, ch, 'id'));
      // Transcripts can make a change too large for Realtime to send whole: read those again.
      const ids = incompleteIds(ch as RowChange<{ id: string }>[]);
      if (!ids.length) return;
      const { data } = await supabase.from('ai_channel_interactions').select('*').in('id', ids);
      setInters((prev) => applyKeyedChanges(prev, asUpdates((data ?? []) as Record<string, any>[]), 'id'));
    },
  });
  useRealtimeTable<Record<string, any>>({
    table: 'ai_call_results', filter: inFilter('interaction_id', interactionIds), requireFilter: true, onResync: load,
    onChanges: async (ch) => {
      setResults((prev) => applyKeyedChanges(prev, ch, 'interaction_id'));
      const ids = incompleteIds(ch as RowChange<{ id: string }>[]);
      if (!ids.length) return;
      const { data } = await supabase.from('ai_call_results').select('*').in('id', ids);
      setResults((prev) => applyKeyedChanges(prev, asUpdates((data ?? []) as Record<string, any>[]), 'interaction_id'));
    },
  });
  const leadId = contact?.lead_id ?? null;
  useRealtimeTable<Record<string, any>>({
    table: 'leads', event: 'UPDATE', filter: leadId ? `id=eq.${leadId}` : null, requireFilter: true,
    onChanges: (ch) => setLead((prev: any) => (prev ? applyRowChange(prev, ch as RowChange<{ id: string }>[]) : prev)),
  });

  // A new call (or a lead created from this contact): read just the new rows.
  useEffect(() => {
    const unseen = interactionIds.filter((x) => !fetchedInteractions.current.has(x));
    if (!unseen.length) return;
    unseen.forEach((x) => fetchedInteractions.current.add(x));
    void fetchCalls(unseen).then((calls) => {
      setInters((prev) => ({ ...prev, ...calls.inters }));
      setResults((prev) => ({ ...prev, ...calls.results }));
    });
  }, [interactionIds]);
  useEffect(() => {
    if (!leadId || lead?.id === leadId) return;
    void supabase.from('leads').select('*').eq('id', leadId).maybeSingle().then(({ data }) => setLead(data));
  }, [leadId, lead?.id]);

  // Safety net, because Realtime can drop events: a slow full reload while the tab is visible.
  useVisibleInterval(load, hasLive ? 60_000 : 120_000);

  const current = useMemo(() => attempts.find((a) => a.id === selected) ?? attempts[0], [attempts, selected]);
  const inter = current?.interaction_id ? inters[current.interaction_id] : null;
  const res = current?.interaction_id ? results[current.interaction_id] : null;

  const timeline = useMemo(() => {
    const ev: { at: string; text: string }[] = [];
    attempts.forEach((a) => {
      const i = a.interaction_id ? inters[a.interaction_id] : null;
      ev.push({ at: a.started_at, text: 'Call initiated' });
      (i?.metadata?.control_log ?? []).forEach((l: any) => ev.push({ at: l.at, text: `${l.action === 'graceful' ? 'End Gracefully' : 'End Now'} by ${l.by_name}` }));
      if (a.ended_at) ev.push({ at: a.ended_at, text: `Call ended — ${label(a.outcome ?? 'unknown')}${a.duration_seconds ? ` (${fmtDur(a.duration_seconds)})` : ''}` });
      if (a.recording_url || a.recording_sid) ev.push({ at: a.ended_at ?? a.started_at, text: 'Recording available' });
      if (a.recording_saved && a.recording_saved_at) ev.push({ at: a.recording_saved_at, text: 'Recording saved' });
      if (a.recording_deleted_at) ev.push({ at: a.recording_deleted_at, text: 'Recording automatically deleted' });
      if (a.error) ev.push({ at: a.ended_at ?? a.started_at, text: `Error: ${a.error.slice(0, 120)}` });
    });
    return ev.sort((x, y) => y.at.localeCompare(x.at));
  }, [attempts, inters]);

  if (loading) return <AppLayout><div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin" /></div></AppLayout>;
  if (!contact || !camp) return <AppLayout><div className="p-6">Contact not found.</div></AppLayout>;

  const p = contact.property ?? {};
  const provider = camp.ai_provider === 'elevenlabs' ? 'ElevenLabs' : 'OpenAI';
  const live = attempts.find((a) => a.state === 'in_progress');
  const liveInter = live?.interaction_id ? inters[live.interaction_id] : null;

  return (
    <AppLayout>
      <div className="space-y-4 p-4 md:p-6">
        <Button variant="ghost" size="sm" onClick={() => navigate(`/campaigns/calls/${camp.id}`)}><ArrowLeft className="me-1 h-4 w-4" />{camp.name}</Button>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold">{contact.full_name || contact.phone}</h1>
          <Badge variant="outline" className="capitalize">{contact.status.replace(/_/g, ' ')}</Badge>
          {contact.result && <Badge>{RESULTS.find((r) => r.value === contact.result)?.label ?? contact.result}</Badge>}
          {contact.lead_id && <Button size="sm" variant="ghost" onClick={() => navigate(`/leads/${contact.lead_id}`)}>View Lead</Button>}
        </div>

        {liveInter && (
          <LiveCallCard inter={liveInter} name={contact.full_name || contact.phone} phone={contact.phone}
            property={Object.values(p).filter(Boolean).join(' · ')} campaign={camp.name} provider={provider} onChanged={load} />
        )}

        <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr_1fr]">
          <div className="space-y-4">
            <Card><CardHeader className="pb-2"><CardTitle className="text-base">Contact</CardTitle></CardHeader><CardContent>
              <Field k="Name" v={contact.full_name} /><Field k="Phone" v={<span className="inline-flex items-center gap-1"><span>{contact.phone}</span><Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label="Edit phone number" title="Edit phone number" disabled={contact.status === 'calling' || hasLive} onClick={() => setPhoneOpen(true)}><Pencil className="h-3.5 w-3.5" /></Button></span>} />
              <Field k="Email" v={lead?.email ?? (contact.extra as any)?.email} /><Field k="Nationality" v={lead?.nationality} />
              <Field k="Language" v={lead?.language} /><Field k="CRM lead status" v={lead?.status ?? 'Not a lead yet'} />
              <Field k="Source" v={lead?.source ?? `AI Calling: ${camp.name}`} />
            </CardContent></Card>
            <Card><CardHeader className="pb-2"><CardTitle className="text-base">Property / Requirement</CardTitle></CardHeader><CardContent>
              {Object.entries(p).filter(([, v]) => v).map(([k, v]) => <Field key={k} k={label(k)} v={String(v)} />)}
              {Object.entries(contact.extra ?? {}).filter(([, v]) => v).map(([k, v]) => <Field key={k} k={label(k)} v={String(v)} />)}
              {lead?.budget_max && <Field k="Budget" v={`AED ${Number(lead.budget_min ?? 0).toLocaleString()} – ${Number(lead.budget_max).toLocaleString()}`} />}
              <Field k="Purpose" v={lead?.purpose ?? camp.purpose.replace(/_/g, ' ')} />
            </CardContent></Card>
          </div>

          <Card><CardHeader className="pb-2"><CardTitle className="text-base">AI Call Information</CardTitle></CardHeader><CardContent className="space-y-3">
            {attempts.length > 1 && (
              <div className="flex flex-wrap gap-1">{attempts.map((a, i) => (
                <Button key={a.id} size="sm" variant={current?.id === a.id ? 'default' : 'outline'} onClick={() => setSelected(a.id)}>
                  Call {attempts.length - i} · {format(new Date(a.started_at), 'dd MMM')}
                </Button>))}</div>
            )}
            {!current ? <p className="text-sm text-muted-foreground">No calls yet.</p> : (<>
              <div>
                <Field k="Provider" v={provider} /><Field k="Voice" v={<span className="capitalize">{inter?.metadata?.voice || 'cedar'}</span>} />
                <Field k="Campaign" v={camp.name} /><Field k="Call status" v={inter ? liveStatusLabel(inter) : label(current.state)} />
                <Field k="Duration" v={fmtDur(current.duration_seconds ?? inter?.call_duration_seconds ?? null)} />
                <Field k="Date / time" v={format(new Date(current.started_at), 'dd MMM yyyy, HH:mm')} />
                <Field k="Call SID" v={<span className="break-all font-mono text-xs">{current.call_sid}</span>} />
                <Field k="Call outcome" v={label(current.outcome ?? 'in progress')} />
                <Field k="Lead temperature" v={res?.lead_temperature} /><Field k="Disposition" v={contact.result ? RESULTS.find((r) => r.value === contact.result)?.label : null} />
                <Field k="Recommended action" v={res?.next_action} />
              </div>
              {current.state !== 'in_progress' && <CallRecording attempt={current} onChanged={load} />}
              <div><p className="text-xs text-muted-foreground">AI summary</p><p className="whitespace-pre-wrap text-sm">{current.ai_summary?.summary || res?.call_summary || current.summary || inter?.summary || (current.state === 'in_progress' ? 'Summary is written when the call ends.' : '—')}</p></div>
              {current.ai_summary && (<div><p className="mb-1 text-xs text-muted-foreground">Call intelligence</p>
                {INTEL.filter(([k]) => intelVal(current.ai_summary[k])).map(([k, l]) => <Field key={k} k={l} v={intelVal(current.ai_summary[k])} />)}
              </div>)}
              {(current.ai_summary?.key_moments?.length || inter?.transcript_segments?.length) ? (<div>
                <p className="mb-1 text-xs text-muted-foreground">{current.ai_summary?.key_moments?.length ? 'Key moments' : 'Live conversation'}</p>
                <ol className="space-y-1.5 border-l ps-3 text-sm">
                  {(current.ai_summary?.key_moments?.length
                    ? current.ai_summary.key_moments.map((k: any) => ({ t: k.time, text: k.text }))
                    : inter.transcript_segments.slice(-8).map((sg: any) => ({ t: mmss(sg.t), text: `${sg.speaker === 'ai' ? 'AI' : 'Customer'}: ${sg.text}` }))
                  ).map((k: any, i: number) => <li key={i}><span className="me-2 font-mono text-xs text-muted-foreground">{k.t}</span>{k.text}</li>)}
                </ol></div>) : null}
              {inter?.transcript && (<div>
                <Button size="sm" variant="outline" onClick={() => setShowTranscript(!showTranscript)}>{showTranscript ? 'Hide' : 'View'} Full Transcript</Button>
                {showTranscript && <div className="mt-2 max-h-96 space-y-1 overflow-y-auto rounded border p-2 text-sm">
                  {inter.transcript.split('\n').map((l: string, i: number) => {
                    const ai = l.startsWith('Adam:');
                    return <p key={i}><span className={ai ? 'font-semibold text-primary' : 'font-semibold'}>{ai ? 'AI:' : 'Customer:'}</span> {l.replace(/^(Adam|Owner):\s*/, '')}</p>;
                  })}</div>}
              </div>)}
            </>)}
          </CardContent></Card>

          <Card><CardHeader className="pb-2"><CardTitle className="text-base">Timeline</CardTitle></CardHeader><CardContent>
            {timeline.length === 0 ? <p className="text-sm text-muted-foreground">Nothing yet.</p> : (
              <ol className="space-y-3 border-l ps-4">{timeline.map((e, i) => (
                <li key={i} className="relative"><span className="absolute -start-[21px] top-1.5 h-2 w-2 rounded-full bg-primary" />
                  <p className="text-xs text-muted-foreground">{format(new Date(e.at), 'dd MMM, HH:mm:ss')}</p><p className="text-sm">{e.text}</p></li>))}</ol>
            )}
          </CardContent></Card>
        </div>
      </div>
      {phoneOpen && <ContactPhoneDialog contact={contact} onClose={() => setPhoneOpen(false)} onSaved={load} />}
    </AppLayout>
  );
}
