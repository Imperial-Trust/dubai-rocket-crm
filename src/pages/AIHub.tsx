import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Progress } from '@/components/ui/progress';
import { 
  Bot, 
  Phone, 
  MessageCircle, 
  Mail, 
  Play, 
  Pause,
  Settings,
  BarChart3,
  Users,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Sparkles,
  PhoneCall,
  Send,
  Filter,
  Search,
  RefreshCw
} from 'lucide-react';
import { useLeads } from '@/hooks/useLeads';
import { Lead } from '@/types/crm';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';

export default function AIHub() {
  const { leads, loading } = useLeads();
  const [selectedLeads, setSelectedLeads] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [aiGlobalEnabled, setAiGlobalEnabled] = useState(true);
  const [isRunningCampaign, setIsRunningCampaign] = useState(false);

  // Filter leads for bulk operations
  const eligibleLeads = leads.filter(lead => 
    !lead.do_not_contact && 
    lead.status !== 'Won' && 
    lead.status !== 'Lost'
  );

  const filteredLeads = eligibleLeads.filter(lead =>
    lead.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    lead.phone.includes(searchQuery)
  );

  const toggleLeadSelection = (leadId: string) => {
    setSelectedLeads(prev => 
      prev.includes(leadId) 
        ? prev.filter(id => id !== leadId)
        : [...prev, leadId]
    );
  };

  const selectAll = () => {
    if (selectedLeads.length === filteredLeads.length) {
      setSelectedLeads([]);
    } else {
      setSelectedLeads(filteredLeads.map(l => l.id));
    }
  };

  const triggerAICall = async (lead: Lead) => {
    try {
      const { data, error } = await supabase.functions.invoke('ai-voice-call', {
        body: { action: 'initiate', leadId: lead.id }
      });
      if (error) throw error;
      toast.success(`AI call initiated for ${lead.full_name}`);
    } catch (error) {
      console.error('AI call error:', error);
      toast.error('Failed to initiate AI call');
    }
  };

  const triggerAIWhatsApp = async (lead: Lead) => {
    try {
      const { data, error } = await supabase.functions.invoke('ai-orchestrator', {
        body: { leadId: lead.id, forcedChannel: 'whatsapp' }
      });
      if (error) throw error;
      toast.success(`AI WhatsApp initiated for ${lead.full_name}`);
    } catch (error) {
      console.error('AI WhatsApp error:', error);
      toast.error('Failed to initiate AI WhatsApp');
    }
  };

  const runBulkCampaign = async (channel: 'voice' | 'whatsapp' | 'email') => {
    if (selectedLeads.length === 0) {
      toast.error('Please select at least one lead');
      return;
    }

    setIsRunningCampaign(true);
    const channelNames = { voice: 'Voice Calls', whatsapp: 'WhatsApp', email: 'Email Sequence' };
    
    toast.info(`Starting ${channelNames[channel]} campaign for ${selectedLeads.length} leads...`);

    // Process leads sequentially with delay to avoid rate limits
    for (const leadId of selectedLeads) {
      const lead = leads.find(l => l.id === leadId);
      if (!lead) continue;

      try {
        if (channel === 'voice') {
          await supabase.functions.invoke('ai-voice-call', {
            body: { action: 'initiate', leadId }
          });
        } else if (channel === 'whatsapp') {
          await supabase.functions.invoke('ai-orchestrator', {
            body: { leadId, forcedChannel: 'whatsapp' }
          });
        } else if (channel === 'email') {
          await supabase.functions.invoke('ai-email-sequence', {
            body: { leadId, sequenceType: 'follow_up' }
          });
        }
        // Small delay between requests
        await new Promise(resolve => setTimeout(resolve, 500));
      } catch (error) {
        console.error(`Failed for lead ${leadId}:`, error);
      }
    }

    setIsRunningCampaign(false);
    toast.success(`Campaign completed for ${selectedLeads.length} leads`);
    setSelectedLeads([]);
  };

  // Mock analytics data (would come from ai_channel_interactions table)
  const analytics = {
    totalInteractions: 156,
    voiceCalls: 42,
    whatsappMessages: 89,
    emailsSent: 25,
    avgSentiment: 0.72,
    conversionRate: 18,
    responseRate: 64,
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Sparkles className="h-6 w-6 text-accent" />
              AI Hub
            </h1>
            <p className="text-muted-foreground">
              Manage AI-powered lead engagement across all channels
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <Label htmlFor="ai-global" className="text-sm">AI Global</Label>
              <Switch 
                id="ai-global" 
                checked={aiGlobalEnabled} 
                onCheckedChange={setAiGlobalEnabled}
              />
            </div>
            <Button variant="outline" size="sm">
              <Settings className="h-4 w-4 mr-2" />
              Settings
            </Button>
          </div>
        </div>

        <Tabs defaultValue="campaigns" className="space-y-4">
          <TabsList>
            <TabsTrigger value="campaigns" className="gap-2">
              <Send className="h-4 w-4" />
              Campaigns
            </TabsTrigger>
            <TabsTrigger value="analytics" className="gap-2">
              <BarChart3 className="h-4 w-4" />
              Analytics
            </TabsTrigger>
            <TabsTrigger value="settings" className="gap-2">
              <Settings className="h-4 w-4" />
              AI Settings
            </TabsTrigger>
          </TabsList>

          {/* Campaigns Tab */}
          <TabsContent value="campaigns" className="space-y-4">
            {/* Quick Stats */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Card>
                <CardContent className="pt-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-accent/10">
                      <Users className="h-5 w-5 text-accent" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold">{eligibleLeads.length}</p>
                      <p className="text-xs text-muted-foreground">Eligible Leads</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-success/10">
                      <CheckCircle2 className="h-5 w-5 text-success" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold">{analytics.responseRate}%</p>
                      <p className="text-xs text-muted-foreground">Response Rate</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-primary/10">
                      <Bot className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold">{analytics.totalInteractions}</p>
                      <p className="text-xs text-muted-foreground">AI Interactions</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="pt-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-warning/10">
                      <BarChart3 className="h-5 w-5 text-warning" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold">{analytics.conversionRate}%</p>
                      <p className="text-xs text-muted-foreground">AI Conversion</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Bulk Campaign Actions */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-lg">Bulk Campaign</CardTitle>
                <CardDescription>
                  Select leads and launch AI campaigns across channels
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Search and Filter */}
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input 
                      placeholder="Search leads..." 
                      className="pl-9"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button 
                      variant="outline" 
                      size="sm"
                      onClick={selectAll}
                    >
                      {selectedLeads.length === filteredLeads.length ? 'Deselect All' : 'Select All'}
                    </Button>
                    <Badge variant="secondary" className="px-3 py-1.5">
                      {selectedLeads.length} selected
                    </Badge>
                  </div>
                </div>

                {/* Lead Selection Grid */}
                <div className="border rounded-lg max-h-64 overflow-y-auto">
                  {loading ? (
                    <div className="p-8 text-center text-muted-foreground">Loading leads...</div>
                  ) : filteredLeads.length === 0 ? (
                    <div className="p-8 text-center text-muted-foreground">No eligible leads found</div>
                  ) : (
                    <div className="divide-y">
                      {filteredLeads.slice(0, 50).map(lead => (
                        <div 
                          key={lead.id}
                          className="flex items-center gap-3 p-3 hover:bg-muted/50 cursor-pointer"
                          onClick={() => toggleLeadSelection(lead.id)}
                        >
                          <Checkbox 
                            checked={selectedLeads.includes(lead.id)}
                            onCheckedChange={() => toggleLeadSelection(lead.id)}
                          />
                          <Avatar className="h-8 w-8">
                            <AvatarFallback className="text-xs">
                              {lead.full_name.split(' ').map(n => n[0]).join('')}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{lead.full_name}</p>
                            <p className="text-xs text-muted-foreground">{lead.phone}</p>
                          </div>
                          <Badge variant="outline" className="text-xs">{lead.status}</Badge>
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={(e) => { e.stopPropagation(); triggerAICall(lead); }}
                            >
                              <PhoneCall className="h-3.5 w-3.5 text-accent" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={(e) => { e.stopPropagation(); triggerAIWhatsApp(lead); }}
                            >
                              <MessageCircle className="h-3.5 w-3.5 text-accent" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Campaign Launch Buttons */}
                <div className="flex flex-wrap gap-3 pt-2">
                  <Button 
                    onClick={() => runBulkCampaign('voice')}
                    disabled={selectedLeads.length === 0 || isRunningCampaign}
                    className="gap-2"
                  >
                    <PhoneCall className="h-4 w-4" />
                    AI Voice Campaign
                  </Button>
                  <Button 
                    variant="secondary"
                    onClick={() => runBulkCampaign('whatsapp')}
                    disabled={selectedLeads.length === 0 || isRunningCampaign}
                    className="gap-2"
                  >
                    <MessageCircle className="h-4 w-4" />
                    AI WhatsApp Campaign
                  </Button>
                  <Button 
                    variant="outline"
                    onClick={() => runBulkCampaign('email')}
                    disabled={selectedLeads.length === 0 || isRunningCampaign}
                    className="gap-2"
                  >
                    <Mail className="h-4 w-4" />
                    AI Email Sequence
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Analytics Tab */}
          <TabsContent value="analytics" className="space-y-4">
            <div className="grid md:grid-cols-2 gap-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Channel Performance</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Phone className="h-4 w-4 text-accent" />
                        <span className="text-sm">Voice Calls</span>
                      </div>
                      <span className="font-medium">{analytics.voiceCalls}</span>
                    </div>
                    <Progress value={(analytics.voiceCalls / analytics.totalInteractions) * 100} className="h-2" />
                  </div>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <MessageCircle className="h-4 w-4 text-success" />
                        <span className="text-sm">WhatsApp</span>
                      </div>
                      <span className="font-medium">{analytics.whatsappMessages}</span>
                    </div>
                    <Progress value={(analytics.whatsappMessages / analytics.totalInteractions) * 100} className="h-2" />
                  </div>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Mail className="h-4 w-4 text-info" />
                        <span className="text-sm">Email</span>
                      </div>
                      <span className="font-medium">{analytics.emailsSent}</span>
                    </div>
                    <Progress value={(analytics.emailsSent / analytics.totalInteractions) * 100} className="h-2" />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Sentiment Analysis</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-center py-8">
                    <div className="text-center">
                      <div className="text-5xl font-bold text-success">{Math.round(analytics.avgSentiment * 100)}%</div>
                      <p className="text-sm text-muted-foreground mt-2">Positive Sentiment</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-4 pt-4 border-t">
                    <div className="text-center">
                      <CheckCircle2 className="h-5 w-5 text-success mx-auto mb-1" />
                      <p className="text-lg font-semibold">72%</p>
                      <p className="text-xs text-muted-foreground">Positive</p>
                    </div>
                    <div className="text-center">
                      <AlertCircle className="h-5 w-5 text-warning mx-auto mb-1" />
                      <p className="text-lg font-semibold">21%</p>
                      <p className="text-xs text-muted-foreground">Neutral</p>
                    </div>
                    <div className="text-center">
                      <XCircle className="h-5 w-5 text-destructive mx-auto mb-1" />
                      <p className="text-lg font-semibold">7%</p>
                      <p className="text-xs text-muted-foreground">Negative</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Recent AI Interactions */}
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-lg">Recent AI Interactions</CardTitle>
                <Button variant="ghost" size="sm">
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Refresh
                </Button>
              </CardHeader>
              <CardContent>
                <div className="text-center py-8 text-muted-foreground">
                  <Bot className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p>AI interaction history will appear here</p>
                  <p className="text-sm">Start a campaign to see results</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Settings Tab */}
          <TabsContent value="settings" className="space-y-4">
            <div className="grid md:grid-cols-2 gap-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Voice AI Settings</CardTitle>
                  <CardDescription>Configure AI voice call behavior</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium">Enable Voice AI</p>
                      <p className="text-xs text-muted-foreground">Allow AI to make voice calls</p>
                    </div>
                    <Switch defaultChecked />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium">Auto-escalate to human</p>
                      <p className="text-xs text-muted-foreground">When lead requests callback</p>
                    </div>
                    <Switch defaultChecked />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm">Voice Model</Label>
                    <Badge variant="outline">Hybrid: Gemini + ElevenLabs</Badge>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">WhatsApp AI Settings</CardTitle>
                  <CardDescription>Configure AI WhatsApp behavior</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium">Enable WhatsApp AI</p>
                      <p className="text-xs text-muted-foreground">Allow AI to respond on WhatsApp</p>
                    </div>
                    <Switch defaultChecked />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium">Auto-respond to new leads</p>
                      <p className="text-xs text-muted-foreground">Immediately engage new leads</p>
                    </div>
                    <Switch defaultChecked />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm">Response Model</Label>
                    <Badge variant="outline">Gemini 3 Flash</Badge>
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Knowledge Base</CardTitle>
                <CardDescription>Add business details to make AI smarter</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-center py-8 border-2 border-dashed rounded-lg">
                  <Sparkles className="h-10 w-10 mx-auto mb-3 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground mb-4">
                    Share your property listings, scripts, and business details to train the AI
                  </p>
                  <Button variant="outline">
                    Configure Knowledge Base
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
