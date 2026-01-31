import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Loader2, Phone, MessageSquare, Mail, Brain, Sparkles, Play, Pause, History } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Lead } from '@/types/crm';

interface AIEngagementPanelProps {
  lead: Lead;
  onRefresh?: () => void;
}

interface AIInteraction {
  id: string;
  channel: string;
  direction: string;
  status: string;
  transcript: string | null;
  sentiment: string | null;
  created_at: string;
  ai_model: string | null;
}

interface OrchestrationLog {
  id: string;
  decision: string;
  reasoning: string | null;
  selected_channel: string | null;
  confidence_score: number | null;
  executed: boolean;
  created_at: string;
}

export function AIEngagementPanel({ lead, onRefresh }: AIEngagementPanelProps) {
  const [isLoading, setIsLoading] = useState<string | null>(null);
  const [interactions, setInteractions] = useState<AIInteraction[]>([]);
  const [orchestrationLogs, setOrchestrationLogs] = useState<OrchestrationLog[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const fetchHistory = async () => {
    setLoadingHistory(true);
    try {
      const [interactionsRes, logsRes] = await Promise.all([
        supabase
          .from('ai_channel_interactions')
          .select('*')
          .eq('lead_id', lead.id)
          .order('created_at', { ascending: false })
          .limit(20),
        supabase
          .from('ai_orchestration_log')
          .select('*')
          .eq('lead_id', lead.id)
          .order('created_at', { ascending: false })
          .limit(10),
      ]);

      if (interactionsRes.data) setInteractions(interactionsRes.data);
      if (logsRes.data) setOrchestrationLogs(logsRes.data);
    } catch (error) {
      console.error('Failed to fetch AI history:', error);
    } finally {
      setLoadingHistory(false);
    }
  };

  const initiateVoiceCall = async () => {
    if (!lead.phone) {
      toast.error('Lead has no phone number');
      return;
    }

    setIsLoading('voice');
    try {
      const { data, error } = await supabase.functions.invoke('ai-voice-call', {
        body: { leadId: lead.id, action: 'initiate' },
      });

      if (error) throw error;

      if (data.setup_instructions) {
        toast.info('ElevenLabs Agent ID not configured yet. Check console for setup instructions.');
        console.log('Voice AI Setup:', data.setup_instructions);
      } else {
        toast.success('AI Voice call initiated');
        onRefresh?.();
      }
    } catch (error) {
      console.error('Voice call error:', error);
      toast.error('Failed to initiate voice call');
    } finally {
      setIsLoading(null);
    }
  };

  const triggerOrchestrator = async () => {
    setIsLoading('orchestrator');
    try {
      const { data, error } = await supabase.functions.invoke('ai-orchestrator', {
        body: { leadId: lead.id, trigger: 'manual' },
      });

      if (error) throw error;

      toast.success(`AI decided: ${data.decision?.action || 'No action needed'}`);
      console.log('Orchestrator result:', data);
      fetchHistory();
      onRefresh?.();
    } catch (error) {
      console.error('Orchestrator error:', error);
      toast.error('Failed to run AI orchestrator');
    } finally {
      setIsLoading(null);
    }
  };

  const startEmailSequence = async (sequenceType: string) => {
    if (!lead.email) {
      toast.error('Lead has no email address');
      return;
    }

    setIsLoading('email');
    try {
      const { data, error } = await supabase.functions.invoke('ai-email-sequence', {
        body: { leadId: lead.id, sequenceType },
      });

      if (error) throw error;

      toast.success(`Email sequence "${sequenceType}" started`);
      onRefresh?.();
    } catch (error) {
      console.error('Email sequence error:', error);
      toast.error('Failed to start email sequence');
    } finally {
      setIsLoading(null);
    }
  };

  const channelIcons: Record<string, JSX.Element> = {
    voice: <Phone className="h-4 w-4" />,
    whatsapp: <MessageSquare className="h-4 w-4" />,
    email: <Mail className="h-4 w-4" />,
  };

  const sentimentColors: Record<string, string> = {
    positive: 'bg-success/10 text-success',
    neutral: 'bg-muted text-muted-foreground',
    negative: 'bg-destructive/10 text-destructive',
  };

  return (
    <Card className="border-accent/20">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Brain className="h-5 w-5 text-accent" />
            <CardTitle className="text-lg">AI Engagement</CardTitle>
          </div>
          <Badge variant="outline" className="gap-1">
            <Sparkles className="h-3 w-3" />
            Score: {lead.ai_engagement_score || 0}
          </Badge>
        </div>
        <CardDescription>
          Multi-channel AI outreach for {lead.full_name}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="actions" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="actions">Actions</TabsTrigger>
            <TabsTrigger value="history" onClick={fetchHistory}>
              History
            </TabsTrigger>
          </TabsList>

          <TabsContent value="actions" className="space-y-4 mt-4">
            {/* AI Orchestrator */}
            <div className="p-3 rounded-lg border border-accent/20 bg-accent/5">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <Brain className="h-4 w-4 text-accent" />
                  <span className="font-medium text-sm">Smart Orchestrator</span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={triggerOrchestrator}
                  disabled={isLoading !== null}
                >
                  {isLoading === 'orchestrator' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4 mr-1" />
                      Auto-Decide
                    </>
                  )}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                AI analyzes lead history and picks the best channel
              </p>
            </div>

            {/* Individual Channels */}
            <div className="grid gap-3">
              {/* Voice Call */}
              <div className="flex items-center justify-between p-3 rounded-lg border">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                    <Phone className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <p className="font-medium text-sm">AI Voice Call</p>
                    <p className="text-xs text-muted-foreground">
                      ElevenLabs conversational AI
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  onClick={initiateVoiceCall}
                  disabled={isLoading !== null || !lead.phone || lead.do_not_call}
                >
                  {isLoading === 'voice' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <Play className="h-4 w-4 mr-1" />
                      Call
                    </>
                  )}
                </Button>
              </div>

              {/* WhatsApp */}
              <div className="flex items-center justify-between p-3 rounded-lg border">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-success/10 flex items-center justify-center">
                    <MessageSquare className="h-5 w-5 text-success" />
                  </div>
                  <div>
                    <p className="font-medium text-sm">WhatsApp AI Bot</p>
                    <p className="text-xs text-muted-foreground">
                      Auto-responds to incoming messages
                    </p>
                  </div>
                </div>
                <Badge variant={lead.whatsapp_opt_in ? 'default' : 'secondary'}>
                  {lead.whatsapp_opt_in ? 'Active' : 'Disabled'}
                </Badge>
              </div>

              {/* Email Sequences */}
              <div className="p-3 rounded-lg border">
                <div className="flex items-center gap-3 mb-3">
                  <div className="h-10 w-10 rounded-full bg-info/10 flex items-center justify-center">
                    <Mail className="h-5 w-5 text-info" />
                  </div>
                  <div>
                    <p className="font-medium text-sm">AI Email Sequences</p>
                    <p className="text-xs text-muted-foreground">
                      Automated nurture campaigns
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => startEmailSequence('welcome')}
                    disabled={isLoading !== null || !lead.email}
                  >
                    Welcome
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => startEmailSequence('follow_up')}
                    disabled={isLoading !== null || !lead.email}
                  >
                    Follow-up
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => startEmailSequence('nurture')}
                    disabled={isLoading !== null || !lead.email}
                  >
                    Nurture
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => startEmailSequence('re_engagement')}
                    disabled={isLoading !== null || !lead.email}
                  >
                    Re-engage
                  </Button>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="history" className="mt-4">
            <ScrollArea className="h-[300px]">
              {loadingHistory ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : interactions.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <History className="h-10 w-10 text-muted-foreground/30 mb-2" />
                  <p className="text-sm text-muted-foreground">No AI interactions yet</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {interactions.map((interaction) => (
                    <div
                      key={interaction.id}
                      className="p-3 rounded-lg border bg-muted/30"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          {channelIcons[interaction.channel] || <Sparkles className="h-4 w-4" />}
                          <span className="font-medium text-sm capitalize">
                            {interaction.channel}
                          </span>
                          <Badge variant="outline" className="text-xs">
                            {interaction.direction}
                          </Badge>
                        </div>
                        {interaction.sentiment && (
                          <Badge className={sentimentColors[interaction.sentiment]}>
                            {interaction.sentiment}
                          </Badge>
                        )}
                      </div>
                      {interaction.transcript && (
                        <p className="text-sm text-muted-foreground line-clamp-2">
                          {interaction.transcript}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground mt-2">
                        {new Date(interaction.created_at).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
