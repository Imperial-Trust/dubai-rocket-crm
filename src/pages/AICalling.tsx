import { CampaignsTabs } from '@/components/layout/SectionTabs';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Loader2, Plus, PhoneCall } from 'lucide-react';
import { CampaignFormDialog } from '@/components/campaigns/CampaignFormDialog';
import { CallCampaign, purposeLabel } from '@/components/campaigns/campaignConfig';
import { StatusBadge } from '@/components/campaigns/StatusBadge';
import { CallbacksPanel } from '@/components/campaigns/CallbacksPanel';

type Row = CallCampaign & { total: number; done: number };

export default function AICalling() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('call_campaigns').select('*').order('created_at', { ascending: false });
    const list = (data ?? []) as unknown as CallCampaign[];
    const withCounts = await Promise.all(list.map(async (c) => {
      const [{ count: total }, { count: pending }] = await Promise.all([
        supabase.from('campaign_contacts').select('id', { count: 'exact', head: true }).eq('campaign_id', c.id),
        supabase.from('campaign_contacts').select('id', { count: 'exact', head: true }).eq('campaign_id', c.id).in('status', ['pending', 'calling']),
      ]);
      return { ...c, total: total ?? 0, done: (total ?? 0) - (pending ?? 0) };
    }));
    setRows(withCounts);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <AppLayout>
      <CampaignsTabs />
      <div className="space-y-6 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">AI Calling</h2>
            <p className="text-sm text-muted-foreground">AI phone-call campaigns. Contacts uploaded here stay in the campaign; they become leads only when you choose.</p>
          </div>
          <Button onClick={() => setOpen(true)}><Plus className="mr-2 h-4 w-4" />New Calling Campaign</Button>
        </div>

        <CallbacksPanel />

        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : rows.length === 0 ? (
          <Card><CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <PhoneCall className="h-10 w-10 text-primary" />
            <p className="text-muted-foreground">No calling campaigns yet.</p>
            <Button onClick={() => setOpen(true)}><Plus className="mr-2 h-4 w-4" />Create your first one</Button>
          </CardContent></Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {rows.map((c) => (
              <Card key={c.id} className="cursor-pointer transition hover:border-primary/50" onClick={() => navigate(`/campaigns/calls/${c.id}`)}>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base">{c.name}</CardTitle>
                    <StatusBadge status={c.status} />
                  </div>
                  <Badge variant="outline" className="w-fit">{purposeLabel(c.purpose, c.purpose_custom)}</Badge>
                </CardHeader>
                <CardContent className="space-y-2">
                  <Progress value={c.total ? (c.done / c.total) * 100 : 0} />
                  <p className="text-xs text-muted-foreground">{c.done} of {c.total} contacts called</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
      <CampaignFormDialog open={open} onOpenChange={setOpen} onSaved={(id) => navigate(`/campaigns/calls/${id}`)} />
    </AppLayout>
  );
}
