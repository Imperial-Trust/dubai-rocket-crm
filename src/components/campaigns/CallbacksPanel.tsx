import { useCallback, useEffect, useState } from 'react';
import { useVisibleInterval } from '@/hooks/useVisibleInterval';
import { useRealtimeTable } from '@/hooks/useRealtimeTable';
import { applyRowChanges, incompleteIds } from '@/lib/realtimeMerge';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PhoneIncoming, Check } from 'lucide-react';

type Row = {
  id: string; from_number: string; contact_id: string | null; campaign_id: string | null; contact_name: string | null;
  status: string; duration_seconds: number | null; recording_url: string | null; handled: boolean; created_at: string;
};

const STATUS: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  answered: { label: 'Answered', variant: 'default' },
  missed: { label: 'Missed', variant: 'destructive' },
  voicemail: { label: 'Voicemail', variant: 'secondary' },
  ringing: { label: 'Ringing', variant: 'outline' },
};

/** Calls from people dialing back the AI caller number. */
export function CallbacksPanel({ campaignId }: { campaignId?: string }) {
  const navigate = useNavigate();
  const [rows, setRows] = useState<Row[]>([]);

  const load = useCallback(async () => {
    let q = supabase.from('inbound_calls').select('*').order('created_at', { ascending: false }).limit(100);
    if (campaignId) q = q.eq('campaign_id', campaignId);
    const { data } = await q;
    setRows((data ?? []) as Row[]);
  }, [campaignId]);

  useEffect(() => { load(); }, [load]);
  // New and changed callbacks arrive through Realtime; patch just those rows.
  useRealtimeTable<Row>({
    table: 'inbound_calls', filter: campaignId ? `campaign_id=eq.${campaignId}` : null, onResync: load,
    onChanges: (ch) => {
      setRows((prev) => applyRowChanges(prev, ch, {
        keep: (r) => !campaignId || r.campaign_id === campaignId,
        sort: (a, b) => b.created_at.localeCompare(a.created_at),
        limit: 100,
      }));
      if (incompleteIds(ch).length) void load();
    },
  });
  // Safety net, because Realtime can drop events.
  useVisibleInterval(load, 120_000);

  const markHandled = async (id: string, handled: boolean) => {
    setRows((r) => r.map((x) => (x.id === id ? { ...x, handled } : x)));
    await supabase.from('inbound_calls').update({ handled }).eq('id', id);
  };

  const open = rows.filter((r) => !r.handled && r.status !== 'answered').length;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <PhoneIncoming className="h-4 w-4 text-primary" />Callbacks
          {open > 0 && <Badge variant="destructive">{open} to return</Badge>}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {rows.length === 0 ? (
          <p className="px-6 pb-6 text-sm text-muted-foreground">No one has called back yet.</p>
        ) : (
          <div className="divide-y">
            {rows.map((r) => (
              <div key={r.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 text-sm ${r.handled ? 'opacity-60' : ''}`}>
                <div className="min-w-[140px] text-xs text-muted-foreground">{format(new Date(r.created_at), 'dd MMM, HH:mm')}</div>
                <div className="min-w-[180px] flex-1">
                  {r.contact_id && r.campaign_id ? (
                    <button className="text-start font-medium text-primary hover:underline" onClick={() => navigate(`/campaigns/calls/${r.campaign_id}/contact/${r.contact_id}`)}>
                      {r.contact_name || r.from_number}
                    </button>
                  ) : <span className="font-medium">Unknown caller</span>}
                  <a href={`tel:${r.from_number}`} className="block font-mono text-xs text-muted-foreground hover:text-primary">{r.from_number}</a>
                </div>
                <Badge variant={STATUS[r.status]?.variant ?? 'outline'}>{STATUS[r.status]?.label ?? r.status}</Badge>
                {r.duration_seconds ? <span className="text-xs text-muted-foreground">{Math.floor(r.duration_seconds / 60)}:{String(r.duration_seconds % 60).padStart(2, '0')}</span> : null}
                {r.recording_url && <audio controls preload="none" src={r.recording_url} className="h-8 max-w-[220px]" />}
                <Button size="sm" variant={r.handled ? 'ghost' : 'outline'} onClick={() => markHandled(r.id, !r.handled)}>
                  <Check className="me-1 h-3 w-3" />{r.handled ? 'Done' : 'Mark done'}
                </Button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
