import { useEffect, useMemo, useState } from 'react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Clock, Send, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lead: { id: string; full_name: string; phone: string } | null;
  onSent?: () => void;
}

interface Template {
  name: string;
  language: string;
  components?: { type: string; text?: string }[];
}

interface Status {
  canSend: boolean;
  doNotContact: boolean;
  windowOpen: boolean;
  windowExpiresAt: string | null;
}

async function readError(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json();
      return body?.error || 'Request failed';
    } catch {
      return 'Request failed';
    }
  }
  return error instanceof Error ? error.message : 'Request failed';
}

export function WhatsAppComposeDialog({ open, onOpenChange, lead, onSent }: Props) {
  const [status, setStatus] = useState<Status | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');
  const [templates, setTemplates] = useState<Template[]>([]);
  const [templatesConfigured, setTemplatesConfigured] = useState(true);
  const [templateKey, setTemplateKey] = useState('');
  const [manualTemplate, setManualTemplate] = useState('');
  const [params, setParams] = useState<string[]>([]);

  useEffect(() => {
    if (!open || !lead) return;
    setMessage(''); setTemplateKey(''); setManualTemplate(''); setParams([]); setStatus(null);
    setLoading(true);
    Promise.all([
      supabase.functions.invoke('send-whatsapp', { body: { action: 'status', leadId: lead.id } }),
      supabase.functions.invoke('send-whatsapp', { body: { action: 'list_templates' } }),
    ]).then(async ([s, t]) => {
      if (s.error) toast.error(await readError(s.error));
      else setStatus(s.data);
      if (!t.error) {
        setTemplates(t.data?.templates ?? []);
        setTemplatesConfigured(t.data?.configured !== false);
      }
    }).finally(() => setLoading(false));
  }, [open, lead]);

  const selected = useMemo(
    () => templates.find(t => `${t.name}|${t.language}` === templateKey),
    [templates, templateKey],
  );
  const bodyText = selected?.components?.find(c => c.type === 'BODY')?.text ?? '';
  const varCount = useMemo(() => {
    const m = bodyText.match(/\{\{\d+\}\}/g);
    return m ? new Set(m).size : 0;
  }, [bodyText]);

  useEffect(() => { setParams(Array(varCount).fill('')); }, [varCount]);

  const useTemplate = status ? !status.windowOpen : false;

  const send = async () => {
    if (!lead) return;
    let body: Record<string, unknown> = { leadId: lead.id };
    if (useTemplate) {
      const name = selected?.name || manualTemplate.trim();
      if (!name) return toast.error('Choose a template');
      if (params.some(p => !p.trim())) return toast.error('Fill in all template fields');
      body = {
        ...body,
        templateName: name,
        templateLanguage: selected?.language || 'en_US',
        ...(varCount ? { templateComponents: [{ type: 'body', parameters: params.map(text => ({ type: 'text', text })) }] } : {}),
      };
    } else {
      if (!message.trim()) return toast.error('Type a message');
      body.message = message.trim();
    }
    setSending(true);
    const { error } = await supabase.functions.invoke('send-whatsapp', { body });
    setSending(false);
    if (error) return toast.error(await readError(error));
    toast.success('WhatsApp message sent');
    onSent?.();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>WhatsApp {lead?.full_name}</DialogTitle>
          <DialogDescription className="font-mono">{lead?.phone}</DialogDescription>
        </DialogHeader>

        {loading || !status ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : status.doNotContact ? (
          <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4" /> This lead is marked Do Not Contact.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
              <Clock className="h-4 w-4 mt-0.5 shrink-0" />
              {status.windowOpen
                ? <>Chat window open until {new Date(status.windowExpiresAt!).toLocaleString()}. You can write freely.</>
                : <>This lead hasn't messaged in the last 24 hours. WhatsApp only allows an approved template until they reply.</>}
            </div>

            {useTemplate ? (
              <div className="space-y-3">
                {templatesConfigured && templates.length > 0 ? (
                  <Select value={templateKey} onValueChange={setTemplateKey}>
                    <SelectTrigger><SelectValue placeholder="Choose an approved template" /></SelectTrigger>
                    <SelectContent>
                      {templates.map(t => (
                        <SelectItem key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>
                          {t.name} ({t.language})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <div className="space-y-1">
                    <Label>Approved template name</Label>
                    <Input value={manualTemplate} onChange={e => setManualTemplate(e.target.value)} placeholder="e.g. property_follow_up" />
                  </div>
                )}
                {bodyText && <p className="rounded-md bg-muted p-3 text-sm whitespace-pre-wrap">{bodyText}</p>}
                {params.map((p, i) => (
                  <div key={i} className="space-y-1">
                    <Label>{`{{${i + 1}}}`}</Label>
                    <Input value={p} onChange={e => setParams(prev => prev.map((v, j) => (j === i ? e.target.value : v)))} />
                  </div>
                ))}
              </div>
            ) : (
              <Textarea rows={5} value={message} onChange={e => setMessage(e.target.value)} placeholder="Type your message…" maxLength={4096} />
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={send} disabled={sending || loading || !status || status.doNotContact} className="gap-2">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
