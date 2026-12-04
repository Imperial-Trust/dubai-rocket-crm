import { CampaignsTabs } from '@/components/layout/SectionTabs';
import { useState, useEffect, useCallback } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useLeads } from '@/hooks/useLeads';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Checkbox } from '@/components/ui/checkbox';
import { Separator } from '@/components/ui/separator';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ExcelImportDialog } from '@/components/email/ExcelImportDialog';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import {
  Loader2, Send, Clock, FileSpreadsheet, Search, Users, BarChart3, CheckCircle2,
  XCircle, Eye, MousePointerClick, AlertTriangle, RefreshCw, CalendarIcon, Sparkles,
  Plus, Trash2, Mail,
} from 'lucide-react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import LinkExtension from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import UnderlineExtension from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import { EditorToolbar } from '@/components/email/EditorToolbar';
import { Lead } from '@/types/crm';

interface Campaign {
  id: string;
  name: string;
  subject: string;
  status: string;
  total_recipients: number;
  sent_count: number;
  opened_count: number;
  clicked_count: number;
  bounced_count: number;
  scheduled_at: string | null;
  created_at: string;
  completed_at: string | null;
}

interface QueueItem {
  id: string;
  to_address: string;
  to_name: string | null;
  subject: string;
  status: string;
  scheduled_at: string | null;
  sent_at: string | null;
  error_message: string | null;
  campaign_id: string | null;
}

export default function EmailCampaigns() {
  const { user } = useAuth();
  const { leads } = useLeads();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [queueItems, setQueueItems] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedLeads, setSelectedLeads] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [importedContacts, setImportedContacts] = useState<{ name: string; email: string }[]>([]);
  const [campaignName, setCampaignName] = useState('');
  const [campaignSubject, setCampaignSubject] = useState('');
  const [scheduleDate, setScheduleDate] = useState<Date>();
  const [scheduleTime, setScheduleTime] = useState('09:00');
  const [sendMode, setSendMode] = useState<'now' | 'scheduled'>('now');
  const [sending, setSending] = useState(false);
  const [senderEmail, setSenderEmail] = useState<string | null>(null);
  const [senderName, setSenderName] = useState('');
  const [emailSignature, setEmailSignature] = useState<string | null>(null);
  const [aiGenerating, setAiGenerating] = useState(false);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: false }),
      LinkExtension.configure({ openOnClick: false }),
      Placeholder.configure({ placeholder: 'Write your email content...' }),
      UnderlineExtension,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
    ],
    content: '',
    editorProps: {
      attributes: { class: 'prose prose-sm max-w-none min-h-[200px] p-3 focus:outline-none' },
    },
  });

  // Fetch sender info
  useEffect(() => {
    if (!user) return;
    supabase
      .from('profiles')
      .select('sender_email, full_name, email_signature')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setSenderEmail(data.sender_email || null);
          setSenderName(data.full_name);
          setEmailSignature((data as any).email_signature || null);
        }
      });
  }, [user]);

  const fetchData = useCallback(async () => {
    if (!user) return;
    setLoading(true);

    const [campaignsRes, queueRes] = await Promise.all([
      supabase.from('email_campaigns' as any).select('*').order('created_at', { ascending: false }).limit(50),
      supabase.from('email_queue' as any).select('*').order('created_at', { ascending: false }).limit(100),
    ]);

    if (campaignsRes.data) setCampaigns(campaignsRes.data as any);
    if (queueRes.data) setQueueItems(queueRes.data as any);
    setLoading(false);
  }, [user]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const leadsWithEmail = leads.filter(l => l.email && !l.do_not_contact);
  const filteredLeads = leadsWithEmail.filter(l => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return l.full_name.toLowerCase().includes(q) || l.email?.toLowerCase().includes(q);
  });

  const toggleLead = (id: string) => {
    setSelectedLeads(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    if (selectedLeads.size === filteredLeads.length) {
      setSelectedLeads(new Set());
    } else {
      setSelectedLeads(new Set(filteredLeads.map(l => l.id)));
    }
  };

  const handleAIDraft = async () => {
    const firstLeadId = [...selectedLeads][0];
    if (!firstLeadId) {
      toast.error('Select at least one lead for AI context');
      return;
    }
    setAiGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke('ai-email-draft', {
        body: { leadId: firstLeadId, action: 'draft' },
      });
      if (error) throw error;
      if (data?.data?.subject) setCampaignSubject(data.data.subject);
      if (data?.data?.html) editor?.commands.setContent(data.data.html);
      toast.success('AI draft generated!');
    } catch (err) {
      toast.error('Failed to generate AI draft');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleAISubjectLines = async () => {
    const firstLeadId = [...selectedLeads][0];
    if (!firstLeadId) {
      toast.error('Select at least one lead');
      return;
    }
    setAiGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke('ai-email-draft', {
        body: { leadId: firstLeadId, action: 'subject_lines', context: campaignSubject },
      });
      if (error) throw error;
      const lines = data?.data?.subject_lines;
      if (lines?.length) {
        setCampaignSubject(lines[0]);
        toast.success(`${lines.length} subject lines generated. Using the best one.`);
      }
    } catch (err) {
      toast.error('Failed to generate subject lines');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSendCampaign = async () => {
    if (!user || !senderEmail) {
      toast.error('Sender email not configured');
      return;
    }
    if (!campaignSubject.trim()) {
      toast.error('Subject is required');
      return;
    }

    const bodyHtml = editor?.getHTML() || '';
    const bodyText = editor?.getText() || '';
    if (!bodyText.trim()) {
      toast.error('Email content is required');
      return;
    }

    // Build recipient list from selected leads + imported contacts
    const recipients: { to_address: string; to_name: string; lead_id?: string }[] = [];

    for (const leadId of selectedLeads) {
      const lead = leads.find(l => l.id === leadId);
      if (lead?.email) {
        recipients.push({ to_address: lead.email, to_name: lead.full_name, lead_id: lead.id });
      }
    }
    for (const contact of importedContacts) {
      if (contact.email && !recipients.find(r => r.to_address === contact.email)) {
        recipients.push({ to_address: contact.email, to_name: contact.name });
      }
    }

    if (recipients.length === 0) {
      toast.error('No recipients selected');
      return;
    }

    setSending(true);
    try {
      let fullHtml = `<div style="font-family: Arial, sans-serif;">${bodyHtml}</div>`;
      if (emailSignature) {
        fullHtml += `<br/><div style="border-top: 1px solid #e5e7eb; padding-top: 12px; margin-top: 16px; font-size: 13px; color: #6b7280;">${emailSignature}</div>`;
      }

      let scheduledAt: string | null = null;
      if (sendMode === 'scheduled' && scheduleDate) {
        const [hours, minutes] = scheduleTime.split(':').map(Number);
        const dt = new Date(scheduleDate);
        dt.setHours(hours, minutes, 0, 0);
        scheduledAt = dt.toISOString();
      } else {
        scheduledAt = new Date().toISOString();
      }

      // Create campaign
      const { data: campaign, error: campaignError } = await supabase
        .from('email_campaigns' as any)
        .insert({
          name: campaignName || `Campaign ${format(new Date(), 'MMM d HH:mm')}`,
          subject: campaignSubject,
          body_html: fullHtml,
          body_text: bodyText,
          status: sendMode === 'scheduled' ? 'scheduled' : 'sending',
          scheduled_at: scheduledAt,
          total_recipients: recipients.length,
          created_by: user.id,
        } as any)
        .select()
        .single();

      if (campaignError) throw campaignError;

      // Create queue items
      const queueInserts = recipients.map(r => ({
        campaign_id: (campaign as any).id,
        lead_id: r.lead_id || null,
        to_address: r.to_address,
        to_name: r.to_name,
        subject: campaignSubject,
        body_html: fullHtml,
        body_text: bodyText,
        from_address: senderEmail,
        from_name: senderName,
        status: 'pending',
        scheduled_at: scheduledAt,
        created_by: user.id,
      }));

      const { error: queueError } = await supabase
        .from('email_queue' as any)
        .insert(queueInserts as any);

      if (queueError) throw queueError;

      // If sending now, trigger the process function
      if (sendMode === 'now') {
        supabase.functions.invoke('process-email-queue', { body: {} }).catch(console.error);
      }

      toast.success(
        sendMode === 'scheduled'
          ? `Campaign scheduled for ${format(new Date(scheduledAt!), 'MMM d, h:mm a')}`
          : `Sending to ${recipients.length} recipients...`
      );

      // Reset
      setCampaignName('');
      setCampaignSubject('');
      editor?.commands.setContent('');
      setSelectedLeads(new Set());
      setImportedContacts([]);
      setScheduleDate(undefined);
      fetchData();
    } catch (err) {
      console.error('Campaign error:', err);
      toast.error('Failed to create campaign');
    } finally {
      setSending(false);
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'sent': return <CheckCircle2 className="h-4 w-4 text-green-500" />;
      case 'sending': return <Loader2 className="h-4 w-4 animate-spin text-primary" />;
      case 'scheduled': return <Clock className="h-4 w-4 text-amber-500" />;
      case 'failed': return <XCircle className="h-4 w-4 text-destructive" />;
      default: return <Clock className="h-4 w-4 text-muted-foreground" />;
    }
  };

  return (
    <AppLayout pageTitle="Email Campaigns">
      <CampaignsTabs />
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Email Campaigns</h2>
            <p className="text-sm text-muted-foreground">Mass email, scheduled sends & tracking</p>
          </div>
          <Button variant="outline" size="sm" onClick={fetchData} className="gap-2">
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>

        <Tabs defaultValue="compose" className="space-y-4">
          <TabsList>
            <TabsTrigger value="compose" className="gap-2"><Plus className="h-4 w-4" /> New Campaign</TabsTrigger>
            <TabsTrigger value="campaigns" className="gap-2"><BarChart3 className="h-4 w-4" /> Campaigns</TabsTrigger>
            <TabsTrigger value="queue" className="gap-2"><Clock className="h-4 w-4" /> Queue</TabsTrigger>
          </TabsList>

          {/* COMPOSE TAB */}
          <TabsContent value="compose" className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Recipients */}
              <Card className="lg:col-span-1">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <Users className="h-4 w-4" />
                      Recipients ({selectedLeads.size + importedContacts.length})
                    </span>
                    <Button variant="outline" size="sm" onClick={() => setShowImport(true)} className="gap-1 text-xs h-7">
                      <FileSpreadsheet className="h-3 w-3" />
                      Import
                    </Button>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {importedContacts.length > 0 && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Badge variant="secondary" className="text-xs">{importedContacts.length} imported</Badge>
                        <Button aria-label="Clear imported contacts" variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setImportedContacts([])}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                      <Separator />
                    </div>
                  )}

                  <div className="relative">
                    <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      placeholder="Search leads..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="ps-8 h-8 text-sm"
                    />
                  </div>

                  <Button variant="ghost" size="sm" onClick={selectAll} className="w-full text-xs h-7">
                    {selectedLeads.size === filteredLeads.length ? 'Deselect All' : 'Select All'}
                  </Button>

                  <ScrollArea className="h-[300px]">
                    <div className="space-y-1">
                      {filteredLeads.map(lead => (
                        <label
                          key={lead.id}
                          className={cn(
                            'flex items-center gap-2 p-2 rounded-md cursor-pointer hover:bg-muted/50 text-sm',
                            selectedLeads.has(lead.id) && 'bg-primary/5'
                          )}
                        >
                          <Checkbox
                            checked={selectedLeads.has(lead.id)}
                            onCheckedChange={() => toggleLead(lead.id)}
                          />
                          <div className="flex-1 min-w-0">
                            <p className="font-medium truncate text-xs">{lead.full_name}</p>
                            <p className="text-xs text-muted-foreground truncate">{lead.email}</p>
                          </div>
                        </label>
                      ))}
                    </div>
                  </ScrollArea>
                </CardContent>
              </Card>

              {/* Compose Area */}
              <Card className="lg:col-span-2">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Mail className="h-4 w-4" />
                    Compose
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Input
                    placeholder="Campaign name (optional)"
                    value={campaignName}
                    onChange={(e) => setCampaignName(e.target.value)}
                    className="text-sm"
                  />

                  <div className="flex gap-2">
                    <Input
                      placeholder="Email subject"
                      value={campaignSubject}
                      onChange={(e) => setCampaignSubject(e.target.value)}
                      className="text-sm flex-1"
                      maxLength={200}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleAISubjectLines}
                      disabled={aiGenerating}
                      className="gap-1 shrink-0"
                      title="Generate AI subject lines"
                    >
                      {aiGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    </Button>
                  </div>

                  <div className="border rounded-lg overflow-hidden">
                    <EditorToolbar editor={editor} />
                    <EditorContent editor={editor} />
                  </div>

                  {/* Schedule Controls */}
                  <div className="flex items-center gap-3 flex-wrap">
                    <Select value={sendMode} onValueChange={(v: 'now' | 'scheduled') => setSendMode(v)}>
                      <SelectTrigger className="w-[160px] h-9 text-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="now">Send Now</SelectItem>
                        <SelectItem value="scheduled">Schedule</SelectItem>
                      </SelectContent>
                    </Select>

                    {sendMode === 'scheduled' && (
                      <>
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button variant="outline" size="sm" className={cn('gap-2 text-sm', !scheduleDate && 'text-muted-foreground')}>
                              <CalendarIcon className="h-3.5 w-3.5" />
                              {scheduleDate ? format(scheduleDate, 'MMM d, yyyy') : 'Pick date'}
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                              mode="single"
                              selected={scheduleDate}
                              onSelect={setScheduleDate}
                              disabled={(date) => date < new Date()}
                              className={cn("p-3 pointer-events-auto")}
                            />
                          </PopoverContent>
                        </Popover>
                        <Input
                          type="time"
                          value={scheduleTime}
                          onChange={(e) => setScheduleTime(e.target.value)}
                          className="w-[120px] h-9 text-sm"
                        />
                      </>
                    )}
                  </div>

                  <Separator />

                  {/* Action buttons */}
                  <div className="flex items-center justify-between">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleAIDraft}
                      disabled={aiGenerating || selectedLeads.size === 0}
                      className="gap-2"
                    >
                      {aiGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                      AI Draft
                    </Button>

                    <Button
                      onClick={handleSendCampaign}
                      disabled={sending || !senderEmail || (selectedLeads.size === 0 && importedContacts.length === 0)}
                      className="gap-2"
                    >
                      {sending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : sendMode === 'scheduled' ? (
                        <Clock className="h-4 w-4" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      {sendMode === 'scheduled' ? 'Schedule Campaign' : `Send to ${selectedLeads.size + importedContacts.length}`}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* CAMPAIGNS TAB */}
          <TabsContent value="campaigns">
            {loading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : campaigns.length === 0 ? (
              <div className="text-center py-16 text-muted-foreground">
                <BarChart3 className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No campaigns yet</p>
              </div>
            ) : (
              <div className="space-y-3">
                {campaigns.map(c => (
                  <Card key={c.id}>
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          {getStatusIcon(c.status)}
                          <div>
                            <p className="font-medium text-sm">{c.name}</p>
                            <p className="text-xs text-muted-foreground">{c.subject}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-4 text-xs">
                          <div className="flex items-center gap-1" title="Sent">
                            <Send className="h-3 w-3" />
                            {c.sent_count}/{c.total_recipients}
                          </div>
                          <div className="flex items-center gap-1 text-green-600" title="Opened">
                            <Eye className="h-3 w-3" />
                            {c.opened_count}
                          </div>
                          <div className="flex items-center gap-1 text-blue-600" title="Clicked">
                            <MousePointerClick className="h-3 w-3" />
                            {c.clicked_count}
                          </div>
                          {c.bounced_count > 0 && (
                            <div className="flex items-center gap-1 text-destructive" title="Bounced">
                              <AlertTriangle className="h-3 w-3" />
                              {c.bounced_count}
                            </div>
                          )}
                          <span className="text-muted-foreground">
                            {format(new Date(c.created_at), 'MMM d')}
                          </span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* QUEUE TAB */}
          <TabsContent value="queue">
            {loading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : queueItems.length === 0 ? (
              <div className="text-center py-16 text-muted-foreground">
                <Clock className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No queued emails</p>
              </div>
            ) : (
              <div className="bg-card border rounded-xl divide-y">
                {queueItems.map(item => (
                  <div key={item.id} className="px-4 py-3 flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      {getStatusIcon(item.status)}
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{item.to_name || item.to_address}</p>
                        <p className="text-xs text-muted-foreground truncate">{item.subject}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground shrink-0">
                      <Badge variant={item.status === 'sent' ? 'default' : item.status === 'failed' ? 'destructive' : 'secondary'} className="text-xs">
                        {item.status}
                      </Badge>
                      {item.scheduled_at && (
                        <span>{format(new Date(item.scheduled_at), 'MMM d, h:mm a')}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <ExcelImportDialog
        open={showImport}
        onOpenChange={setShowImport}
        mode="mass_email"
        onEmailListReady={(contacts) => {
          setImportedContacts(contacts);
          toast.success(`${contacts.length} contacts imported for mass email`);
        }}
      />
    </AppLayout>
  );
}
