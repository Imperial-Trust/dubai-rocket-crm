import { CampaignsTabs } from '@/components/layout/SectionTabs';
import { useState, useEffect, useCallback } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Slider } from '@/components/ui/slider';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  MessageCircle, Users, Clock, Shield, Play, Pause, Loader2, 
  CheckCircle2, AlertTriangle, X, Plus, FileSpreadsheet, Search
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { ExcelImportDialog } from '@/components/email/ExcelImportDialog';
import { cn } from '@/lib/utils';

interface BulkRecipient {
  id: string;
  name: string;
  phone: string;
  status: 'pending' | 'sending' | 'sent' | 'failed';
  error?: string;
}

const SAFETY_TIPS = [
  'Use approved WhatsApp Business templates for first-time messages',
  'Keep delays between 8-15 seconds per message to avoid rate limits',
  'Send in batches of 20-50 with 2-5 minute breaks between batches',
  'Personalize messages — generic blasts get flagged faster',
  'Avoid shortened URLs, they increase spam risk',
  'Don\'t message leads who haven\'t opted in to WhatsApp',
];

export default function WhatsAppBulk() {
  const { user } = useAuth();
  const [recipients, setRecipients] = useState<BulkRecipient[]>([]);
  const [message, setMessage] = useState('');
  const [useTemplate, setUseTemplate] = useState(true);
  const [templateName, setTemplateName] = useState('');
  const [batchSize, setBatchSize] = useState(20);
  const [delayBetweenMessages, setDelayBetweenMessages] = useState([10]); // seconds
  const [delayBetweenBatches, setDelayBetweenBatches] = useState([180]); // seconds
  const [isSending, setIsSending] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState({ sent: 0, failed: 0, total: 0 });
  const [importOpen, setImportOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [addFromLeadsOpen, setAddFromLeadsOpen] = useState(false);
  const [availableLeads, setAvailableLeads] = useState<any[]>([]);
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(new Set());
  const pauseRef = { current: false };

  // Load pre-selected leads from URL params
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ids = params.getAll('ids');
    if (ids.length > 0) {
      loadLeadsByIds(ids);
    }
  }, []);

  const loadLeadsByIds = async (ids: string[]) => {
    const { data } = await supabase.from('leads').select('id, full_name, phone').in('id', ids);
    if (data) {
      const newRecipients: BulkRecipient[] = data.map(l => ({
        id: l.id,
        name: l.full_name,
        phone: l.phone,
        status: 'pending' as const,
      }));
      setRecipients(prev => {
        const existingIds = new Set(prev.map(r => r.id));
        return [...prev, ...newRecipients.filter(r => !existingIds.has(r.id))];
      });
    }
  };

  const loadAvailableLeads = async () => {
    const { data } = await supabase.from('leads').select('id, full_name, phone')
      .not('phone', 'is', null)
      .order('created_at', { ascending: false })
      .limit(500);
    if (data) {
      const existingIds = new Set(recipients.map(r => r.id));
      setAvailableLeads(data.filter(l => !existingIds.has(l.id)));
    }
    setAddFromLeadsOpen(true);
  };

  const addSelectedLeads = () => {
    const selected = availableLeads.filter(l => selectedLeadIds.has(l.id));
    const newRecipients: BulkRecipient[] = selected.map(l => ({
      id: l.id,
      name: l.full_name,
      phone: l.phone,
      status: 'pending' as const,
    }));
    setRecipients(prev => [...prev, ...newRecipients]);
    setSelectedLeadIds(new Set());
    setAddFromLeadsOpen(false);
    toast.success(`Added ${selected.length} leads`);
  };

  const removeRecipient = (id: string) => {
    setRecipients(prev => prev.filter(r => r.id !== id));
  };

  const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

  const sendBulk = async () => {
    if (recipients.length === 0) return;
    if (!message && !templateName) {
      toast.error('Please enter a message or select a template');
      return;
    }

    setIsSending(true);
    setIsPaused(false);
    pauseRef.current = false;
    const pending = recipients.filter(r => r.status === 'pending');
    setProgress({ sent: 0, failed: 0, total: pending.length });

    // Split into batches
    const batches: BulkRecipient[][] = [];
    for (let i = 0; i < pending.length; i += batchSize) {
      batches.push(pending.slice(i, i + batchSize));
    }

    let sentCount = 0;
    let failCount = 0;

    for (let batchIdx = 0; batchIdx < batches.length; batchIdx++) {
      const batch = batches[batchIdx];

      for (let i = 0; i < batch.length; i++) {
        // Check pause
        while (pauseRef.current) {
          await sleep(500);
        }

        const recipient = batch[i];
        
        // Update status to sending
        setRecipients(prev => prev.map(r => r.id === recipient.id ? { ...r, status: 'sending' } : r));

        try {
          const payload: any = {
            to: recipient.phone,
            leadId: recipient.id,
          };
          
          if (useTemplate && templateName) {
            payload.templateName = templateName;
            payload.templateLanguage = 'en';
          } else {
            // Personalize message
            payload.message = message.replace(/\{name\}/g, recipient.name.split(' ')[0]);
          }

          const { error } = await supabase.functions.invoke('send-whatsapp', { body: payload });

          if (error) throw error;

          setRecipients(prev => prev.map(r => r.id === recipient.id ? { ...r, status: 'sent' } : r));
          sentCount++;
        } catch (err: any) {
          setRecipients(prev => prev.map(r => r.id === recipient.id ? { ...r, status: 'failed', error: err.message } : r));
          failCount++;
        }

        setProgress({ sent: sentCount, failed: failCount, total: pending.length });

        // Random delay between messages (±30%)
        if (i < batch.length - 1) {
          const baseDelay = delayBetweenMessages[0] * 1000;
          const variance = baseDelay * 0.3;
          const delay = baseDelay + (Math.random() * 2 - 1) * variance;
          await sleep(delay);
        }
      }

      // Delay between batches
      if (batchIdx < batches.length - 1) {
        const baseDelay = delayBetweenBatches[0] * 1000;
        const variance = baseDelay * 0.2;
        const delay = baseDelay + (Math.random() * 2 - 1) * variance;
        await sleep(delay);
      }
    }

    setIsSending(false);
    toast.success(`Bulk send complete: ${sentCount} sent, ${failCount} failed`);
  };

  const togglePause = () => {
    pauseRef.current = !pauseRef.current;
    setIsPaused(!isPaused);
  };

  const filteredAvailableLeads = availableLeads.filter(l => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return l.full_name.toLowerCase().includes(q) || l.phone.includes(q);
  });

  const pendingCount = recipients.filter(r => r.status === 'pending').length;

  return (
    <AppLayout pageTitle="WhatsApp Bulk Sender">
      <CampaignsTabs />
      <div className="space-y-6 max-w-5xl">
        <div>
          <h2 className="text-lg font-semibold">WhatsApp Bulk Sender</h2>
          <p className="text-muted-foreground">Send WhatsApp messages safely in batches with smart delays</p>
        </div>

        {/* Safety Tips */}
        <Card className="border-warning/30 bg-warning/5">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Shield className="h-4 w-4 text-warning" />
              Safety Guidelines to Avoid Bans
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {SAFETY_TIPS.map((tip, i) => (
                <li key={i} className="flex items-start gap-2 text-xs text-muted-foreground">
                  <CheckCircle2 className="h-3 w-3 mt-0.5 text-warning shrink-0" />
                  {tip}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: Recipients */}
          <Card className="lg:col-span-1">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm">
                  <Users className="h-4 w-4 inline me-1" />
                  Recipients ({recipients.length})
                </CardTitle>
                <div className="flex gap-1">
                  <Button variant="outline" size="sm" className="h-7 text-xs" onClick={loadAvailableLeads}>
                    <Plus className="h-3 w-3 me-1" />
                    From Leads
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <ScrollArea className="h-[400px]">
                {recipients.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <Users className="h-10 w-10 text-muted-foreground/20 mb-3" />
                    <p className="text-sm text-muted-foreground">No recipients added</p>
                    <p className="text-xs text-muted-foreground mt-1">Add leads from your CRM</p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    {recipients.map(r => (
                      <div key={r.id} className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-muted/50 group">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{r.name}</p>
                          <p className="text-xs text-muted-foreground">{r.phone}</p>
                        </div>
                        {r.status === 'sent' && <CheckCircle2 className="h-4 w-4 text-success shrink-0" />}
                        {r.status === 'failed' && (
                          <span title={r.error}>
                            <AlertTriangle className="h-4 w-4 text-destructive shrink-0" />
                          </span>
                        )}
                        {r.status === 'sending' && <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />}
                        {r.status === 'pending' && !isSending && (
                          <Button aria-label="Remove recipient"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
                            onClick={() => removeRecipient(r.id)}
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </ScrollArea>
            </CardContent>
          </Card>

          {/* Right: Message & Settings */}
          <Card className="lg:col-span-2">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">
                <MessageCircle className="h-4 w-4 inline me-1" />
                Message & Settings
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* Message Type */}
              <div className="space-y-3">
                <div className="flex items-center gap-4">
                  <Label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      checked={useTemplate}
                      onChange={() => setUseTemplate(true)}
                      className="accent-primary"
                    />
                    <span className="text-sm">Template (Recommended)</span>
                  </Label>
                  <Label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      checked={!useTemplate}
                      onChange={() => setUseTemplate(false)}
                      className="accent-primary"
                    />
                    <span className="text-sm">Custom Message</span>
                  </Label>
                </div>

                {useTemplate ? (
                  <div className="space-y-2">
                    <Label className="text-xs">Template Name</Label>
                    <Input
                      placeholder="e.g. hello_world"
                      value={templateName}
                      onChange={e => setTemplateName(e.target.value)}
                      disabled={isSending}
                    />
                    <p className="text-xs text-muted-foreground">
                      Use approved templates from your WhatsApp Business account. Templates are safest for bulk messaging.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Label className="text-xs">Message (use {'{name}'} for personalization)</Label>
                    <Textarea
                      placeholder={`Hi {name}, we have exciting new property opportunities in Dubai...`}
                      value={message}
                      onChange={e => setMessage(e.target.value)}
                      rows={4}
                      disabled={isSending}
                    />
                    <p className="text-xs text-muted-foreground">
                      ⚠️ Custom messages to first-time contacts may be blocked. Use templates for new leads.
                    </p>
                  </div>
                )}
              </div>

              <Separator />

              {/* Batch Settings */}
              <div className="space-y-4">
                <h4 className="text-sm font-medium flex items-center gap-2">
                  <Clock className="h-4 w-4" />
                  Batch Settings
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs">Batch Size</Label>
                    <Select value={String(batchSize)} onValueChange={v => setBatchSize(Number(v))}>
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="10">10 per batch</SelectItem>
                        <SelectItem value="20">20 per batch</SelectItem>
                        <SelectItem value="30">30 per batch</SelectItem>
                        <SelectItem value="50">50 per batch</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs">Delay Between Messages: {delayBetweenMessages[0]}s</Label>
                    <Slider
                      value={delayBetweenMessages}
                      onValueChange={setDelayBetweenMessages}
                      min={5}
                      max={30}
                      step={1}
                      disabled={isSending}
                    />
                    <p className="text-[10px] text-muted-foreground">±30% random variance applied</p>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs">Delay Between Batches: {Math.floor(delayBetweenBatches[0] / 60)}m {delayBetweenBatches[0] % 60}s</Label>
                    <Slider
                      value={delayBetweenBatches}
                      onValueChange={setDelayBetweenBatches}
                      min={60}
                      max={600}
                      step={30}
                      disabled={isSending}
                    />
                    <p className="text-[10px] text-muted-foreground">±20% random variance applied</p>
                  </div>
                </div>
              </div>

              <Separator />

              {/* Progress / Actions */}
              {isSending && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span>Progress: {progress.sent + progress.failed} / {progress.total}</span>
                    <span className="flex items-center gap-3">
                      <span className="text-success">{progress.sent} sent</span>
                      {progress.failed > 0 && <span className="text-destructive">{progress.failed} failed</span>}
                    </span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2">
                    <div
                      className="bg-primary h-2 rounded-full transition-all"
                      style={{ width: `${((progress.sent + progress.failed) / progress.total) * 100}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center gap-3">
                {!isSending ? (
                  <Button
                    onClick={() => setConfirmOpen(true)}
                    disabled={recipients.length === 0 || (!message && !templateName)}
                    className="gap-2"
                  >
                    <Play className="h-4 w-4" />
                    Start Sending ({pendingCount} messages)
                  </Button>
                ) : (
                  <Button
                    onClick={togglePause}
                    variant={isPaused ? 'default' : 'outline'}
                    className="gap-2"
                  >
                    {isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                    {isPaused ? 'Resume' : 'Pause'}
                  </Button>
                )}
                {!isSending && recipients.some(r => r.status !== 'pending') && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setRecipients(prev => prev.map(r => ({ ...r, status: 'pending' as const, error: undefined })));
                      setProgress({ sent: 0, failed: 0, total: 0 });
                    }}
                  >
                    Reset All
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Add from Leads Dialog */}
        <AlertDialog open={addFromLeadsOpen} onOpenChange={setAddFromLeadsOpen}>
          <AlertDialogContent className="max-w-lg">
            <AlertDialogHeader>
              <AlertDialogTitle>Add Leads as Recipients</AlertDialogTitle>
              <AlertDialogDescription>
                Select leads to add to the bulk send list
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-3">
              <div className="relative">
                <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search leads..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="ps-9"
                />
              </div>
              <ScrollArea className="h-[300px] border rounded-lg">
                <div className="divide-y">
                  {filteredAvailableLeads.map(lead => (
                    <label
                      key={lead.id}
                      className="flex items-center gap-3 px-3 py-2 hover:bg-muted/50 cursor-pointer"
                    >
                      <Checkbox
                        checked={selectedLeadIds.has(lead.id)}
                        onCheckedChange={() => {
                          setSelectedLeadIds(prev => {
                            const next = new Set(prev);
                            if (next.has(lead.id)) next.delete(lead.id);
                            else next.add(lead.id);
                            return next;
                          });
                        }}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{lead.full_name}</p>
                        <p className="text-xs text-muted-foreground">{lead.phone}</p>
                      </div>
                    </label>
                  ))}
                  {filteredAvailableLeads.length === 0 && (
                    <div className="py-8 text-center text-sm text-muted-foreground">No leads found</div>
                  )}
                </div>
              </ScrollArea>
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={addSelectedLeads} disabled={selectedLeadIds.size === 0}>
                Add {selectedLeadIds.size} Lead{selectedLeadIds.size !== 1 ? 's' : ''}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Confirm Send Dialog */}
        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Start Bulk Send?</AlertDialogTitle>
              <AlertDialogDescription>
                You're about to send {useTemplate ? 'a template message' : 'a custom message'} to {pendingCount} recipients
                in batches of {batchSize} with ~{delayBetweenMessages[0]}s between messages.
                <br /><br />
                Estimated time: ~{Math.ceil((pendingCount * delayBetweenMessages[0] + Math.floor(pendingCount / batchSize) * delayBetweenBatches[0]) / 60)} minutes.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={() => { setConfirmOpen(false); sendBulk(); }}>
                Start Sending
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <ExcelImportDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          mode="leads"
          onImportComplete={() => {}}
        />
      </div>
    </AppLayout>
  );
}
