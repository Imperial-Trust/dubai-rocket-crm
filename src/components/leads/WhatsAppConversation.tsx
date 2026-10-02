import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { Loader2, MessageCircle } from 'lucide-react';

interface Msg {
  id: string;
  direction: string;
  transcript: string | null;
  created_at: string;
  ai_model: string | null;
  metadata: Record<string, any> | null;
}

export function WhatsAppConversation({ leadId, refreshKey }: { leadId: string; refreshKey?: number }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('ai_channel_interactions')
      .select('id, direction, transcript, created_at, ai_model, metadata')
      .eq('lead_id', leadId)
      .eq('channel', 'whatsapp')
      .order('created_at', { ascending: true })
      .limit(200);
    setMsgs((data as Msg[]) ?? []);
    setLoading(false);
  }, [leadId]);

  useEffect(() => { load(); }, [load, refreshKey]);

  useEffect(() => {
    const ch = supabase
      .channel(`wa-${leadId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ai_channel_interactions', filter: `lead_id=eq.${leadId}` }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [leadId, load]);

  if (loading) return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (!msgs.length) {
    return (
      <div className="flex flex-col items-center py-10 text-center text-sm text-muted-foreground">
        <MessageCircle className="h-10 w-10 mb-2 opacity-30" /> No WhatsApp messages yet.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {msgs.map(m => {
        const out = m.direction === 'outbound';
        const who = out ? (m.metadata?.sent_by_name || (m.ai_model ? 'AI' : 'Imperial Trust')) : 'Lead';
        return (
          <div key={m.id} className={cn('flex', out ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[80%] rounded-lg px-3 py-2 text-sm', out ? 'bg-primary text-primary-foreground' : 'bg-muted')}>
              <p className="whitespace-pre-wrap break-words">{m.transcript}</p>
              <p className="mt-1 text-[10px] opacity-70">{who} · {new Date(m.created_at).toLocaleString()}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
