import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVisibleInterval } from '@/hooks/useVisibleInterval';
import { useRealtimeTable } from '@/hooks/useRealtimeTable';
import { applyRowChange, applyRowChanges, asUpdates, byNewestAttempt, incompleteIds, inFilter, type RowChange } from '@/lib/realtimeMerge';
import { useNavigate, useParams } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { supabase } from '@/integrations/supabase/repoClient';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { AlertTriangle, ArrowLeft, Loader2, Play, Pause, Square, Upload, UserPlus, Pencil, PhoneOutgoing } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { CampaignFormDialog } from '@/components/campaigns/CampaignFormDialog';
import { ContactImportDialog } from '@/components/campaigns/ContactImportDialog';
import { BRIEF_FIELDS, CONTACT_STATUS, CallCampaign, CampaignContact, purposeLabel, RESULTS } from '@/components/campaigns/campaignConfig';
import { StatusBadge } from '@/components/campaigns/StatusBadge';
import { LiveInteraction } from '@/components/campaigns/LiveCallCard';
import { CampaignCallMonitor } from '@/components/campaigns/CampaignCallMonitor';
import { CallReport } from '@/components/campaigns/CallReport';
import { VoiceSettingsPanel } from '@/components/campaigns/VoiceSettingsPanel';
import { ContactPhoneDialog } from '@/components/campaigns/ContactPhoneDialog';
import { useCallingPolicy } from '@/hooks/useCallingPolicy';

interface Attempt { id: string; contact_id: string; state?: string; interaction_id?: string | null; outcome: string | null; duration_seconds: number | null; summary: string | null; recording_url: string | null; started_at: string; ended_at?: string | null; phone_number?: string | null; error?: string | null }

const resultLabel = (r: string | null) => RESULTS.find((x) => x.value === r)?.label ?? r ?? '—';
const fmtDur = (s: number | null) => (s ? `${Math.floor(s / 60)}m ${s % 60}s` : '—');
const LIVE_COLS = 'id, status, created_at, metadata';

/** Reads interactions (500 at a time): the number each one dialled, and the rows of calls in progress. */
async function fetchInteractions(ids: string[], liveIds: Set<string>) {
  const numbers: Record<string, string> = {};
  const live: LiveInteraction[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    const { data } = await supabase.from('ai_channel_interactions').select(LIVE_COLS).in('id', ids.slice(i, i + 500));
    for (const interaction of (data ?? []) as LiveInteraction[]) {
      const meta = interaction.metadata as Record<string, unknown> | null;
      if (typeof meta?.to_number === 'string') numbers[interaction.id] = meta.to_number;
      if (liveIds.has(interaction.id)) live.push(interaction);
    }
  }
  return { numbers, live };
}

export default function AICallingCampaign() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [camp, setCamp] = useState<CallCampaign | null>(null);
  const [contacts, setContacts] = useState<CampaignContact[]>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [importOpen, setImportOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // Why the last start or resume was refused (for example the consent check in the database).
  const [startError, setStartError] = useState<string | null>(null);
  const policy = useCallingPolicy();
  const [live, setLive] = useState<LiveInteraction[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [nextCount, setNextCount] = useState(100);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [phoneContact, setPhoneContact] = useState<CampaignContact | null>(null);
  const [dialedNumbers, setDialedNumbers] = useState<Record<string, string>>({});
  // Interactions already read once (for the dialled number), so live updates don't read them again.
  const fetchedInteractions = useRef(new Set<string>());

  const load = useCallback(async () => {
    if (!id) return;
    // The server returns at most 1,000 rows per request, so page through everything.
    const fetchAll = async (make: (from: number, to: number) => any) => {
      const PAGE = 1000; const out: any[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await make(from, from + PAGE - 1);
        if (error) return { data: out, error };
        out.push(...(data ?? []));
        if (!data || data.length < PAGE) break;
      }
      return { data: out };
    };
    const [c, ct, at] = await Promise.all([
      supabase.from('call_campaigns').select('*').eq('id', id).maybeSingle(),
      fetchAll((f, t) => supabase.from('campaign_contacts').select('*').eq('campaign_id', id).order('upload_seq' as never).range(f, t)),
      fetchAll((f, t) => supabase.from('campaign_call_attempts').select('*').eq('campaign_id', id).order('started_at', { ascending: false }).order('id').range(f, t)),
    ]);
    const atList = (at.data ?? []) as Attempt[];
    const interactionIds = [...new Set(atList.flatMap((a) => a.interaction_id ? [a.interaction_id] : []))];
    const liveIdSet = new Set(atList.filter((a) => a.state === 'in_progress' && a.interaction_id).map((a) => a.interaction_id as string));
    const { numbers, live: liveRows } = await fetchInteractions(interactionIds, liveIdSet);
    interactionIds.forEach((x) => fetchedInteractions.current.add(x));
    // Set everything together, so the effect below doesn't read the same interactions again.
    setCamp(c.data as unknown as CallCampaign);
    setContacts((ct.data ?? []) as unknown as CampaignContact[]);
    setAttempts(atList);
    setDialedNumbers(numbers);
    setLive(liveRows);
    if (!c.error && !ct.error && !at.error) setUpdatedAt(Date.now());
    setLoading(false);
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // Live updates: patch the rows that changed instead of reloading the whole campaign.
  const touched = () => setUpdatedAt(Date.now());
  useRealtimeTable<CallCampaign>({
    table: 'call_campaigns', filter: id ? `id=eq.${id}` : null, requireFilter: true, onResync: load,
    onChanges: async (ch) => {
      setCamp((prev) => applyRowChange(prev, ch));
      touched();
      if (!incompleteIds(ch).length || !id) return;
      const { data } = await supabase.from('call_campaigns').select('*').eq('id', id).maybeSingle();
      if (data) setCamp(data as unknown as CallCampaign);
    },
  });
  useRealtimeTable<CampaignContact>({
    table: 'campaign_contacts', filter: id ? `campaign_id=eq.${id}` : null, requireFilter: true, onResync: load,
    onChanges: async (ch) => {
      setContacts((prev) => applyRowChanges(prev, ch));
      touched();
      // Realtime leaves out the values of very large rows: read those rows again.
      const ids = incompleteIds(ch);
      if (!ids.length) return;
      const { data } = await supabase.from('campaign_contacts').select('*').in('id', ids);
      setContacts((prev) => applyRowChanges(prev, asUpdates((data ?? []) as unknown as CampaignContact[])));
    },
  });
  useRealtimeTable<Attempt>({
    table: 'campaign_call_attempts', filter: id ? `campaign_id=eq.${id}` : null, requireFilter: true, onResync: load,
    onChanges: async (ch) => {
      setAttempts((prev) => applyRowChanges(prev, ch, { sort: byNewestAttempt }));
      touched();
      const ids = incompleteIds(ch);
      if (!ids.length) return;
      const { data } = await supabase.from('campaign_call_attempts').select('*').in('id', ids);
      setAttempts((prev) => applyRowChanges(prev, asUpdates((data ?? []) as Attempt[]), { sort: byNewestAttempt }));
    },
  });

  // When a call starts or ends, add or drop its live card; read only interactions not seen yet.
  const liveRef = useRef(live);
  const liveIdsRef = useRef(new Set<string>());
  useEffect(() => { liveRef.current = live; }, [live]);
  useEffect(() => {
    const liveIds = new Set(attempts.filter((a) => a.state === 'in_progress' && a.interaction_id).map((a) => a.interaction_id as string));
    liveIdsRef.current = liveIds;
    setLive((prev) => (prev.every((l) => liveIds.has(l.id)) ? prev : prev.filter((l) => liveIds.has(l.id))));
    const have = new Set(liveRef.current.map((l) => l.id));
    const missingLive = [...liveIds].filter((x) => !have.has(x));
    const unseen = attempts.flatMap((a) => (a.interaction_id && !fetchedInteractions.current.has(a.interaction_id) ? [a.interaction_id] : []));
    const toFetch = [...new Set([...missingLive, ...unseen])];
    if (!toFetch.length) return;
    toFetch.forEach((x) => fetchedInteractions.current.add(x));
    void fetchInteractions(toFetch, liveIds).then(({ numbers, live: rows }) => {
      if (Object.keys(numbers).length) setDialedNumbers((prev) => ({ ...prev, ...numbers }));
      // The call may have ended while we were reading it.
      if (rows.length) setLive((prev) => applyRowChanges(prev, asUpdates(rows), { keep: (r) => liveIdsRef.current.has(r.id) }));
    });
  }, [attempts]);

  // Status and transcript of the calls in progress.
  const liveFilter = useMemo(() => inFilter('id', live.map((l) => l.id)), [live]);
  useRealtimeTable<LiveInteraction>({
    table: 'ai_channel_interactions', event: 'UPDATE', filter: liveFilter, requireFilter: true,
    onChanges: async (ch) => {
      const onlyLive = (rows: LiveInteraction[], changes: RowChange<LiveInteraction>[]) => changes.filter((x) => rows.some((l) => l.id === x.new.id));
      setLive((prev) => applyRowChanges(prev, onlyLive(prev, ch)));
      touched();
      const ids = incompleteIds(ch);
      if (!ids.length) return;
      const { data } = await supabase.from('ai_channel_interactions').select(LIVE_COLS).in('id', ids);
      setLive((prev) => applyRowChanges(prev, onlyLive(prev, asUpdates((data ?? []) as LiveInteraction[]))));
    },
  });

  // Safety net, because Realtime can drop events: a slow full reload while the tab is visible.
  useVisibleInterval(load, live.length || camp?.status === 'running' ? 60_000 : 120_000);

  const lastAttempt = useMemo(() => {
    const m = new Map<string, Attempt>();
    attempts.forEach((a) => { if (!m.has(a.contact_id)) m.set(a.contact_id, a); });
    return m;
  }, [attempts]);

  const stats = useMemo(() => {
    const called = contacts.filter((c) => c.attempts > 0).length;
    const answered = contacts.filter((c) => c.last_outcome === 'answered').length;
    const conversations = attempts.filter((a) => (a.duration_seconds ?? 0) >= 30).length;
    const by = (r: string) => contacts.filter((c) => c.result === r).length;
    const secs = attempts.reduce((s, a) => s + (a.duration_seconds ?? 0), 0);
    return [
      ['Total Contacts', contacts.length], ['Called', called], ['Answered', answered], ['Conversations', conversations],
      ['Interested', by('interested')], ['Not Interested', by('not_interested')], ['Follow Up', by('follow_up')],
      ['Leads Created', contacts.filter((c) => c.lead_id).length],
      ['Remaining Contacts', contacts.filter((c) => ['pending', 'calling'].includes(c.status)).length],
      ['Total Call Minutes', Math.round(secs / 60)],
    ] as [string, number][];
  }, [contacts, attempts]);

  const setStatus = async (status: string) => {
    if (!camp) return;
    if (status === 'running' && !contacts.some((c) => c.status === 'pending')) { toast.error('Upload contacts before starting.'); return; }
    const patch: Record<string, unknown> = { status };
    if (status === 'running') {
      const ans = window.prompt('How many numbers should Adam call this session?\nThe campaign pauses by itself after that many calls, and Resume continues where it left off.\nLeave empty to call everyone left.', '');
      if (ans === null) return;
      const n = parseInt(ans, 10);
      if (ans.trim() && (!n || n < 1)) { toast.error('Enter a number above 0, or leave it empty.'); return; }
      patch.session_call_limit = n || null; patch.session_calls_made = 0;
      patch.backend_error = null; patch.backend_error_at = null;
    }
    if (status === 'paused' || status === 'completed') { patch.session_call_limit = null; patch.session_calls_made = 0; }
    setBusy(status);
    if (status === 'running' && !(camp as any).started_at) patch.started_at = new Date().toISOString();
    if (status === 'completed') patch.completed_at = new Date().toISOString();
    const { error } = await supabase.from('call_campaigns').update(patch as never).eq('id', camp.id);
    setBusy(null);
    if (error) {
      if (status === 'running') setStartError(error.message);
      toast.error(error.message);
    } else {
      setStartError(null);
      toast.success(`Campaign ${status === 'completed' ? 'stopped' : status}`);
      load();
    }
  };

  // Re-queue chosen contacts: fresh attempt count, no retry wait, campaign switched back on.
  const callAgain = async (ids: string[]) => {
    if (!camp || !ids.length) return;
    let eligible = contacts.filter((c) => ids.includes(c.id) && !c.do_not_contact && c.status !== 'do_not_call' && c.status !== 'calling');
    if (!eligible.length) { toast.error('None of the selected numbers can be called (opted out or already on a call).'); return; }
    const { data: ans } = await supabase.from('answered_numbers' as never).select('phone_normalized').in('phone_normalized', eligible.map((c) => c.phone_normalized));
    const spoke = new Set(((ans ?? []) as { phone_normalized: string }[]).map((r) => r.phone_normalized));
    const already = eligible.filter((c) => spoke.has(c.phone_normalized));
    let approve = false;
    if (already.length) {
      approve = window.confirm(`${already.length} of these number${already.length > 1 ? 's have' : ' has'} already spoken with Adam (in this or another campaign).\n\nPress OK to call ${already.length > 1 ? 'them' : 'it'} once more anyway, or Cancel to skip ${already.length > 1 ? 'them' : 'it'}.`);
      if (!approve) eligible = eligible.filter((c) => !spoke.has(c.phone_normalized));
      if (!eligible.length) return;
    }
    setBusy('redial');
    // A new Call again replaces any earlier selection that was never dialled.
    let { error } = await supabase.from('campaign_contacts').update({ redial_requested: false } as never).eq('campaign_id', camp.id).eq('redial_requested' as never, true as never);
    if (!error) ({ error } = await supabase.from('campaign_contacts').update({ status: 'pending', attempts: 0, last_attempt_at: null, redial_requested: true } as never).in('id', eligible.map((c) => c.id)));
    if (!error && approve) ({ error } = await supabase.from('campaign_contacts').update({ duplicate_approved: true } as never).in('id', already.map((c) => c.id)));
    if (!error) {
      // Only dial the chosen numbers, then pause — never continue into the rest of the list.
      const patch: Record<string, unknown> = { status: 'running', completed_at: null, backend_error: null, backend_error_at: null, session_call_limit: eligible.length, session_calls_made: 0 };
      if (!(camp as any).started_at) patch.started_at = new Date().toISOString();
      const r = await supabase.from('call_campaigns').update(patch as never).eq('id', camp.id);
      if (r.error) { setBusy(null); setStartError(r.error.message); toast.error(r.error.message); return; }
      setStartError(null);
    }
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    const skipped = ids.length - eligible.length;
    toast.success(`${eligible.length} number${eligible.length > 1 ? 's' : ''} queued to call again${skipped ? ` (${skipped} skipped)` : ''}. Adam calls ${eligible.length > 1 ? 'them' : 'it'} as soon as the calling hours and the daily and weekly call limits allow, so some may wait until a later day.`);
    setSelected(new Set());
    load();
  };

  const addToLeads = async (c: CampaignContact) => {
    if (!camp || !user) return;
    setBusy(c.id);
    const a = lastAttempt.get(c.id);
    const prop = Object.entries(c.property ?? {}).filter(([, v]) => v).map(([k, v]) => `• ${k}: ${v}`).join('\n');
    const notes = [
      `From AI Calling campaign: ${camp.name} (${purposeLabel(camp.purpose, camp.purpose_custom)})`,
      prop && `Property:\n${prop}`,
      c.result && `Result: ${resultLabel(c.result)}`,
      a?.summary && `Adam's call summary: ${a.summary}`,
      c.notes && `Notes: ${c.notes}`,
    ].filter(Boolean).join('\n\n');
    const { data: lead, error } = await supabase.from('leads').insert({
      full_name: c.full_name || c.phone, phone: c.phone_normalized ? `+${c.phone_normalized}` : c.phone,
      source: 'Other', source_campaign: `AI Calling: ${camp.name}`, status: 'New', lead_notes: notes,
      preferred_area: c.property?.community || camp.brief?.community || null, created_by: user.id, assigned_to: null,
    } as never).select('id').single();
    if (error || !lead) { setBusy(null); toast.error(error?.message ?? 'Could not create lead'); return; }
    await supabase.from('campaign_contacts').update({ lead_id: (lead as any).id } as never).eq('id', c.id);
    setBusy(null);
    toast.success('Added to Fresh Leads');
    load();
  };

  if (loading) return <AppLayout><div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin" /></div></AppLayout>;
  if (!camp) return <AppLayout><div className="p-6">Campaign not found.</div></AppLayout>;

  return (
    <AppLayout>
      <div className="space-y-5 p-4 md:p-6">
        <Button variant="ghost" size="sm" onClick={() => navigate('/campaigns/calls')}><ArrowLeft className="me-1 h-4 w-4" />AI Calling</Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2"><h1 className="text-2xl font-semibold">{camp.name}</h1><StatusBadge status={camp.status} /></div>
            <p className="text-sm text-muted-foreground">{purposeLabel(camp.purpose, camp.purpose_custom)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {camp.status === 'draft' && <Button onClick={() => setStatus('running')} disabled={!!busy}><Play className="me-1 h-4 w-4" />Start Calling</Button>}
            {camp.status === 'running' && <Button variant="outline" onClick={() => setStatus('paused')} disabled={!!busy}><Pause className="me-1 h-4 w-4" />Pause</Button>}
            {camp.status === 'paused' && <Button onClick={() => setStatus('running')} disabled={!!busy}><Play className="me-1 h-4 w-4" />Resume</Button>}
            {['running', 'paused'].includes(camp.status) && <Button variant="destructive" onClick={() => setStatus('completed')} disabled={!!busy}><Square className="me-1 h-4 w-4" />Stop</Button>}
          </div>
        </div>
        {startError && (
          <div role="alert" className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="flex-1"><p className="font-medium">The campaign could not start</p><p>{startError}</p>
              <p className="mt-1 text-xs">If consent is missing, use Edit to confirm it, then start again.</p></div>
            <Button size="sm" variant="ghost" onClick={() => setStartError(null)} aria-label="Dismiss">✕</Button>
          </div>
        )}
        {(camp as any).backend_error && (
          <div className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div><p className="font-medium">Calling is not working</p><p>{(camp as any).backend_error}</p>
              {(camp as any).backend_error_at && <p className="mt-1 text-xs opacity-80">Since {format(new Date((camp as any).backend_error_at), 'dd MMM yyyy, HH:mm')}</p>}</div>
          </div>
        )}
        {camp.status === 'running' && (() => {
          const t = (camp as any).backend_checked_at ? new Date((camp as any).backend_checked_at).getTime() : 0;
          const startedAgo = Date.now() - new Date((camp as any).updated_at ?? 0).getTime();
          return (!t || Date.now() - t > 3 * 60_000) && startedAgo > 3 * 60_000 ? (
            <div className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>This campaign says Running, but the calling system hasn't checked in for over 3 minutes. Calls may not be going out.</p>
            </div>) : null;
        })()}
        {camp.status === 'running' && (camp as any).session_call_limit && (
          <p className="text-sm font-medium">This session: {(camp as any).session_calls_made ?? 0} of {(camp as any).session_call_limit} calls made — pauses automatically after that.</p>
        )}
        <p className="text-xs text-muted-foreground">
          {policy.data
            ? `Adam only starts calls between ${policy.data.call_window_start.slice(0, 5)} and ${policy.data.call_window_end.slice(0, 5)} ${policy.data.use_destination_time_zone ? "in each number's local time" : `(${policy.data.default_time_zone})`}, at most ${policy.data.max_attempts_per_day ?? 'unlimited'} a day and ${policy.data.max_attempts_per_week ?? 'unlimited'} a week per number. `
            : 'Adam only starts calls within the calling hours and call limits set in Settings > Calling policy. '}
          Use "Call again" to redial any contact. Opted-out and do-not-contact numbers are skipped automatically.
        </p>

        <VoiceSettingsPanel
          value={{ provider: (camp as any).ai_provider ?? 'openai', model: (camp as any).ai_model ?? null, voice: (camp as any).ai_voice ?? null, voiceId: (camp as any).ai_voice_id ?? null, style: (camp as any).speaking_style ?? 'energetic' }}
          onChange={async (v) => {
            const patch = { ai_provider: v.provider, ai_model: v.model, ai_voice: v.voice, ai_voice_id: v.voiceId, speaking_style: v.style };
            setCamp((c: any) => ({ ...c, ...patch }));
            const { error } = await supabase.from('call_campaigns').update(patch as any).eq('id', camp.id);
            if (error) toast.error('Could not save voice settings'); else toast.success('Voice settings saved');
          }}
        />

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {stats.map(([label, v]) => (
            <Card key={label}><CardContent className="p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-semibold">{v}</p></CardContent></Card>
          ))}
        </div>

        <Tabs defaultValue="contacts">
          <TabsList className="h-auto max-w-full flex-wrap justify-start"><TabsTrigger value="contacts">Contacts</TabsTrigger><TabsTrigger value="results">Call History</TabsTrigger><TabsTrigger value="report">Report</TabsTrigger><TabsTrigger value="details">Details</TabsTrigger></TabsList>

          <TabsContent value="report"><CallReport contacts={contacts} campaignName={camp.name} /></TabsContent>

          <TabsContent value="contacts" className="space-y-3">
            <CampaignCallMonitor campaign={camp} contacts={contacts} attempts={attempts} live={live} updatedAt={updatedAt} onRefresh={load} onOpen={(contactId) => navigate(`/campaigns/calls/${camp.id}/contact/${contactId}`)} />
            {(() => { const held = contacts.filter((c) => c.status === 'held_duplicate'); return held.length ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
                <p><span className="font-medium">{held.length} number{held.length > 1 ? 's were' : ' was'} not called</span> because {held.length > 1 ? 'they have' : 'it has'} already spoken with Adam. They stay on hold until you decide.</p>
                <Button size="sm" variant="outline" onClick={() => setSelected(new Set(held.map((c) => c.id)))}>Select these</Button>
              </div>) : null; })()}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setImportOpen(true)}><Upload className="me-1 h-4 w-4" />Upload Excel / CSV</Button>
              <Button disabled={!selected.size || busy === 'redial'} onClick={() => callAgain([...selected])}><PhoneOutgoing className="me-1 h-4 w-4" />Call selected again{selected.size ? ` (${selected.size})` : ''}</Button>
              <div className="flex items-center gap-1 rounded-md border border-border px-2">
                <span className="text-sm text-muted-foreground">Select next</span>
                <input type="number" min={1} value={nextCount} onChange={(e) => setNextCount(Math.max(1, Number(e.target.value) || 1))} aria-label="How many contacts to select" className="h-8 w-16 rounded border border-input bg-background px-1 text-sm" />
                <Button size="sm" variant="ghost" onClick={() => {
                  const next = contacts.filter((c) => c.status === 'pending' && !c.do_not_contact && !lastAttempt.get(c.id)).slice(0, nextCount);
                  if (!next.length) { toast.error('No uncalled contacts left.'); return; }
                  setSelected(new Set(next.map((c) => c.id)));
                  toast.success(`Selected the next ${next.length} uncalled contacts`);
                }}>Select</Button>
              </div>
              {selected.size > 0 && <Button variant="ghost" onClick={() => setSelected(new Set())}>Clear selection</Button>}
            </div>
            <Card><div className="overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead className="w-8"><Checkbox aria-label="Select all" checked={contacts.length > 0 && selected.size === contacts.length} onCheckedChange={(v) => setSelected(v ? new Set(contacts.map((c) => c.id)) : new Set())} /></TableHead><TableHead>Name</TableHead><TableHead>Phone</TableHead><TableHead>Property</TableHead><TableHead>Status</TableHead><TableHead>Result</TableHead><TableHead>Duration</TableHead><TableHead>Summary</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {contacts.length === 0 && <TableRow><TableCell colSpan={9} className="py-8 text-center text-muted-foreground">No contacts yet. Upload a spreadsheet to begin.</TableCell></TableRow>}
                {contacts.map((c) => { const a = lastAttempt.get(c.id); return (
                  <TableRow key={c.id}>
                    <TableCell><Checkbox aria-label={`Select ${c.full_name || c.phone}`} checked={selected.has(c.id)} onCheckedChange={(v) => setSelected((s) => { const n = new Set(s); v ? n.add(c.id) : n.delete(c.id); return n; })} /></TableCell>
                    <TableCell className="font-medium"><button className="text-start text-primary hover:underline" onClick={() => navigate(`/campaigns/calls/${camp.id}/contact/${c.id}`)}>{c.full_name || c.phone}</button></TableCell>
                    <TableCell><div className="flex items-center gap-1"><span className="whitespace-nowrap">{c.phone || '—'}</span><Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label={`Edit phone for ${c.full_name || c.phone}`} title={c.status === 'calling' ? 'Wait until the call ends to edit' : 'Edit phone number'} disabled={c.status === 'calling'} onClick={() => setPhoneContact(c)}><Pencil className="h-3.5 w-3.5" /></Button></div></TableCell>
                    <TableCell className="max-w-[180px] truncate text-xs" title={[...Object.entries(c.property ?? {}), ...Object.entries(c.extra ?? {})].filter(([, v]) => v).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join('\n')}>{Object.values(c.property ?? {}).filter(Boolean).join(' · ') || '—'}{Object.keys(c.extra ?? {}).length > 0 && <span className="ms-1 text-muted-foreground">+{Object.keys(c.extra).length} more</span>}</TableCell>
                    <TableCell><Badge variant={c.status === 'held_duplicate' ? 'destructive' : 'outline'} className="capitalize">{CONTACT_STATUS[c.status] ?? c.status.replace(/_/g, ' ')}</Badge>{c.attempts > 0 && <span className="ms-1 text-xs text-muted-foreground">×{c.attempts}</span>}</TableCell>
                    <TableCell>{resultLabel(c.result)}</TableCell>
                    <TableCell>{fmtDur(a?.duration_seconds ?? null)}</TableCell>
                    <TableCell className="max-w-[260px] text-xs text-muted-foreground">{a?.summary || c.notes || '—'}</TableCell>
                    <TableCell className="flex gap-1">{c.status !== 'calling' && !c.do_not_contact && <Button size="sm" variant="outline" disabled={busy === 'redial'} onClick={() => callAgain([c.id])}><PhoneOutgoing className="me-1 h-3 w-3" />Call again</Button>}{c.lead_id
                      ? <Button size="sm" variant="ghost" onClick={() => navigate(`/leads/${c.lead_id}`)}>View Lead</Button>
                      : <Button size="sm" variant="outline" disabled={busy === c.id} onClick={() => addToLeads(c)}><UserPlus className="me-1 h-3 w-3" />Add to Leads</Button>}</TableCell>
                  </TableRow>); })}
              </TableBody>
            </Table></div></Card>
          </TabsContent>

          <TabsContent value="results">
            <Card><div className="overflow-x-auto"><Table>
              <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Contact</TableHead><TableHead>Number called</TableHead><TableHead>Outcome</TableHead><TableHead>Duration</TableHead><TableHead>Summary</TableHead><TableHead>Recording</TableHead></TableRow></TableHeader>
              <TableBody>
                {attempts.length === 0 && <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">No calls yet.</TableCell></TableRow>}
                {attempts.map((a) => { const c = contacts.find((x) => x.id === a.contact_id); return (
                  <TableRow key={a.id}>
                    <TableCell className="whitespace-nowrap text-xs">{format(new Date(a.started_at), 'dd MMM yyyy, HH:mm')}</TableCell>
                    <TableCell>{c ? <button className="text-start text-primary hover:underline" onClick={() => navigate(`/campaigns/calls/${camp.id}/contact/${c.id}`)}>{c.full_name || c.phone}</button> : '—'}</TableCell>
                    <TableCell className="whitespace-nowrap font-mono text-xs">{a.phone_number || (a.interaction_id ? dialedNumbers[a.interaction_id] : null) || '—'}</TableCell>
                    <TableCell className="capitalize">{(a.outcome ?? 'in progress').replace(/_/g, ' ')}</TableCell>
                    <TableCell>{fmtDur(a.duration_seconds)}</TableCell>
                    <TableCell className="max-w-[320px] text-xs text-muted-foreground">{a.summary || '—'}</TableCell>
                    <TableCell>{a.recording_url ? <a className="text-primary underline" href={a.recording_url} target="_blank" rel="noreferrer">Listen</a> : '—'}</TableCell>
                  </TableRow>); })}
              </TableBody>
            </Table></div></Card>
          </TabsContent>

          <TabsContent value="details">
            <Card><CardContent className="space-y-3 p-4">
              <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}><Pencil className="me-1 h-3 w-3" />Edit</Button>
              {BRIEF_FIELDS[camp.purpose]?.map((f) => camp.brief?.[f.key] ? (
                <div key={f.key}><p className="text-xs text-muted-foreground">{f.label}</p><p className="whitespace-pre-wrap text-sm">{camp.brief[f.key]}</p></div>
              ) : null)}
              <div className="grid grid-cols-2 gap-3 pt-2 text-sm sm:grid-cols-3">
                <div><p className="text-xs text-muted-foreground">Calls at the same time</p>{camp.concurrency}</div>
                <div><p className="text-xs text-muted-foreground">Wait between calls</p>{camp.wait_seconds}s</div>
                <div><p className="text-xs text-muted-foreground">Start wrapping up after</p>{Math.round(camp.wrapup_seconds / 60)} min</div>
                <div><p className="text-xs text-muted-foreground">AI provider</p>{camp.ai_provider === 'elevenlabs' ? 'ElevenLabs (EL)' : 'OpenAI (OAI)'}</div>
                <div><p className="text-xs text-muted-foreground">Voice</p><span className="capitalize">{camp.ai_voice || 'Cedar (default)'}</span></div>
                <div><p className="text-xs text-muted-foreground">Speaking style</p><span className="capitalize">{camp.speaking_style || 'energetic'}</span></div>
              </div>
            </CardContent></Card>
          </TabsContent>
        </Tabs>
      </div>
      <ContactImportDialog open={importOpen} onOpenChange={setImportOpen} campaignId={camp.id} onDone={load} />
      <CampaignFormDialog open={editOpen} onOpenChange={setEditOpen} campaign={camp} onSaved={() => load()} />
      {phoneContact && <ContactPhoneDialog contact={phoneContact} onClose={() => setPhoneContact(null)} onSaved={load} />}
    </AppLayout>
  );
}
