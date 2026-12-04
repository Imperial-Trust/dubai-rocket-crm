import { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import LinkExtension from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import UnderlineExtension from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import { EditorToolbar } from '@/components/email/EditorToolbar';
import {
  Loader2, Send, Paperclip, X, FileIcon, ImageIcon, FileText,
  Sparkles, Minus, Maximize2, ChevronDown,
} from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import * as XLSX from 'xlsx';
import { sanitizeHtml } from '@/lib/sanitizeHtml';

interface StandaloneComposeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSent?: () => void;
  replyTo?: { subject: string; messageId: string; threadId: string; toAddress: string; leadId?: string };
  forwardBody?: { subject: string; html: string; text: string; originalFrom: string; originalTo: string; originalDate: string };
}

interface Attachment {
  file: File;
  name: string;
  size: number;
  type: string;
  url?: string;
}

interface RecipientTag {
  email: string;
  name?: string;
}

const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024;
const MAX_TOTAL_SIZE = 25 * 1024 * 1024;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(type: string) {
  if (type.startsWith('image/')) return <ImageIcon className="h-3.5 w-3.5" />;
  if (type.includes('pdf')) return <FileText className="h-3.5 w-3.5" />;
  return <FileIcon className="h-3.5 w-3.5" />;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function StandaloneComposeDialog({ open, onOpenChange, onSent, replyTo, forwardBody }: StandaloneComposeDialogProps) {
  const { user } = useAuth();
  const [subject, setSubject] = useState('');
  const [sending, setSending] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [senderEmail, setSenderEmail] = useState<string | null>(null);
  const [senderName, setSenderName] = useState('');
  const [emailSignature, setEmailSignature] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [recipients, setRecipients] = useState<RecipientTag[]>([]);
  const [toInput, setToInput] = useState('');
  const [ccRecipients, setCcRecipients] = useState<RecipientTag[]>([]);
  const [ccInput, setCcInput] = useState('');
  const [showCc, setShowCc] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);
  const toInputRef = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: false }),
      LinkExtension.configure({ openOnClick: false, HTMLAttributes: { class: 'text-primary underline cursor-pointer' } }),
      Placeholder.configure({ placeholder: 'Write your message...' }),
      UnderlineExtension,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
    ],
    content: '',
    editorProps: {
      attributes: { class: 'prose prose-sm max-w-none min-h-[160px] p-3 focus:outline-none' },
    },
  });

  useEffect(() => {
    if (!user) return;
    supabase.from('profiles').select('sender_email, full_name, email_signature').eq('id', user.id).maybeSingle()
      .then(({ data }) => {
        if (data) {
          setSenderEmail(data.sender_email || null);
          setSenderName(data.full_name);
          setEmailSignature((data as any).email_signature || null);
        }
      });
  }, [user]);

  useEffect(() => {
    if (!open) return;
    if (forwardBody) {
      setSubject(forwardBody.subject.startsWith('Fwd:') ? forwardBody.subject : `Fwd: ${forwardBody.subject}`);
      setRecipients([]);
      setCcRecipients([]);
      const forwardHeader = `<br/><br/><p>---------- Forwarded message ----------</p><p><strong>From:</strong> ${forwardBody.originalFrom}</p><p><strong>Date:</strong> ${forwardBody.originalDate}</p><p><strong>Subject:</strong> ${forwardBody.subject}</p><p><strong>To:</strong> ${forwardBody.originalTo}</p><br/>`;
      const body = forwardBody.html || `<p>${forwardBody.text || ''}</p>`;
      editor?.commands.setContent(forwardHeader + body);
    } else if (replyTo) {
      setSubject(replyTo.subject.startsWith('Re:') ? replyTo.subject : `Re: ${replyTo.subject}`);
      if (replyTo.toAddress && isValidEmail(replyTo.toAddress)) {
        setRecipients([{ email: replyTo.toAddress }]);
      }
      editor?.commands.setContent('');
    } else {
      setSubject('');
      setRecipients([]);
      setCcRecipients([]);
      editor?.commands.setContent('');
    }
    setAttachments([]);
    setMinimized(false);
  }, [open, replyTo, forwardBody, editor]);

  // Add a recipient from the to input
  const addRecipient = useCallback((input: string, setList: React.Dispatch<React.SetStateAction<RecipientTag[]>>, setInput: React.Dispatch<React.SetStateAction<string>>) => {
    const trimmed = input.trim().replace(/,|;$/, '');
    if (!trimmed) return;
    if (isValidEmail(trimmed)) {
      setList(prev => prev.some(r => r.email === trimmed) ? prev : [...prev, { email: trimmed }]);
      setInput('');
    } else {
      toast.error(`"${trimmed}" is not a valid email address`);
    }
  }, []);

  const handleToKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (['Enter', ',', ';', 'Tab'].includes(e.key)) {
      e.preventDefault();
      addRecipient(toInput, setRecipients, setToInput);
    } else if (e.key === 'Backspace' && !toInput && recipients.length > 0) {
      setRecipients(prev => prev.slice(0, -1));
    }
  };

  const handleCcKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (['Enter', ',', ';', 'Tab'].includes(e.key)) {
      e.preventDefault();
      addRecipient(ccInput, setCcRecipients, setCcInput);
    } else if (e.key === 'Backspace' && !ccInput && ccRecipients.length > 0) {
      setCcRecipients(prev => prev.slice(0, -1));
    }
  };

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const currentTotal = attachments.reduce((sum, a) => sum + a.size, 0);
    for (const file of files) {
      if (file.size > MAX_ATTACHMENT_SIZE) { toast.error(`${file.name} exceeds 10MB`); continue; }
      if (currentTotal + file.size > MAX_TOTAL_SIZE) { toast.error('Total size exceeds 25MB'); break; }
      setAttachments(prev => [...prev, { file, name: file.name, size: file.size, type: file.type }]);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [attachments]);

  const handleExcelImport = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const wb = XLSX.read(evt.target?.result, { type: 'binary' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows: Record<string, string>[] = XLSX.utils.sheet_to_json(ws, { defval: '' });
        const headers = Object.keys(rows[0] || {}).map(h => h.toLowerCase());
        const emailCol = headers.find(h => h.includes('email'));
        const nameCol = headers.find(h => h.includes('name'));
        if (!emailCol) { toast.error('No email column found in spreadsheet'); return; }
        let added = 0;
        const newRecipients: RecipientTag[] = [];
        for (const row of rows) {
          const emailKey = Object.keys(row).find(k => k.toLowerCase() === emailCol) || '';
          const email = (row[emailKey] || '').trim();
          const nameKey = nameCol ? Object.keys(row).find(k => k.toLowerCase() === nameCol) || '' : '';
          const name = nameKey ? (row[nameKey] || '').trim() : undefined;
          if (isValidEmail(email)) { newRecipients.push({ email, name }); added++; }
        }
        setRecipients(prev => {
          const existing = new Set(prev.map(r => r.email));
          return [...prev, ...newRecipients.filter(r => !existing.has(r.email))];
        });
        toast.success(`Added ${added} recipients from spreadsheet`);
      } catch {
        toast.error('Failed to parse spreadsheet');
      }
    };
    reader.readAsBinaryString(file);
    if (excelInputRef.current) excelInputRef.current.value = '';
  }, []);

  const uploadAttachments = async (): Promise<{ name: string; url: string; size: number; content_type: string }[]> => {
    const results: { name: string; url: string; size: number; content_type: string }[] = [];
    for (const attachment of attachments) {
      const path = `${user!.id}/${Date.now()}_${attachment.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const { data, error } = await supabase.storage.from('email-attachments').upload(path, attachment.file);
      if (error) { toast.error(`Failed to upload ${attachment.name}`); continue; }
      const { data: urlData } = supabase.storage.from('email-attachments').getPublicUrl(data.path);
      results.push({
        name: attachment.name,
        url: urlData.publicUrl,
        size: attachment.size,
        content_type: attachment.type || 'application/octet-stream',
      });
    }
    return results;
  };

  const handleAIDraft = async () => {
    setAiGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke('ai-email-draft', {
        body: { action: 'draft', tone: 'professional', subject: subject || undefined },
      });
      if (error) throw error;
      if (data?.data?.subject && !replyTo) setSubject(data.data.subject);
      if (data?.data?.html) editor?.commands.setContent(data.data.html);
      toast.success('AI draft generated!');
    } catch { toast.error('Failed to generate AI draft'); }
    finally { setAiGenerating(false); }
  };

  const handleAIRewrite = async (tone: string) => {
    const content = editor?.getHTML() || '';
    if (!content.trim()) { toast.error('Write something first'); return; }
    setAiGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke('ai-email-draft', {
        body: { action: 'rewrite', existingContent: content, tone },
      });
      if (error) throw error;
      if (data?.data?.html) editor?.commands.setContent(data.data.html);
      toast.success(`Rewritten with ${tone} tone`);
    } catch { toast.error('Failed to rewrite'); }
    finally { setAiGenerating(false); }
  };

  const handleSend = async () => {
    // Flush any partial input
    const allRecipients = [...recipients];
    if (toInput.trim() && isValidEmail(toInput.trim())) allRecipients.push({ email: toInput.trim() });

    if (allRecipients.length === 0) { toast.error('Add at least one recipient'); return; }
    if (!subject.trim()) { toast.error('Subject is required'); return; }
    const bodyText = editor?.getText() || '';
    if (!bodyText.trim()) { toast.error('Message body is required'); return; }
    if (!senderEmail) { toast.error('Your sender email is not configured. Contact an admin.'); return; }

    setSending(true);
    try {
      const uploaded = attachments.length > 0 ? await uploadAttachments() : [];
      let bodyHtml = `<div style="font-family: Arial, sans-serif;">${editor?.getHTML() || ''}</div>`;
      if (emailSignature) {
        bodyHtml += `<br/><div style="border-top: 1px solid #e5e7eb; padding-top: 12px; margin-top: 16px; font-size: 13px; color: #6b7280;">${emailSignature}</div>`;
      }
      if (uploaded.length > 0) {
        bodyHtml += `<br/><div style="border-top: 1px solid #e5e7eb; padding-top: 12px; margin-top: 8px;"><p style="font-size: 13px; color: #6b7280; margin-bottom: 8px;">📎 Attachments:</p>`;
        for (const att of uploaded) {
          bodyHtml += `<p style="margin: 4px 0;"><a href="${att.url}" style="color: #2563eb; text-decoration: underline; font-size: 13px;">${att.name}</a> (${formatFileSize(att.size)})</p>`;
        }
        bodyHtml += `</div>`;
      }

      const fromAddress = `${senderName} <${senderEmail}>`;
      const toAddresses = allRecipients.map(r => r.name ? `${r.name} <${r.email}>` : r.email);

      // Send to each recipient (or as array if backend supports it)
      const { error } = await supabase.functions.invoke('send-email', {
        body: {
          to: toAddresses.length === 1 ? toAddresses[0] : toAddresses,
          subject: subject.trim(),
          html: bodyHtml,
          text: bodyText,
          from: fromAddress,
          leadId: replyTo?.leadId,
          attachments: uploaded,
          inReplyTo: replyTo?.messageId,
          threadId: replyTo?.threadId,
        },
      });
      if (error) throw error;

      toast.success(`Email sent to ${allRecipients.length} recipient${allRecipients.length > 1 ? 's' : ''}`);
      onOpenChange(false);
      onSent?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send email');
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  // Minimized pill at bottom
  if (minimized) {
    return (
      <div className="fixed bottom-4 end-4 z-50">
        <button
          onClick={() => setMinimized(false)}
          className="flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2.5 rounded-full shadow-lg text-sm font-medium hover:bg-primary/90 transition-colors"
        >
          <Send className="h-3.5 w-3.5" />
          New Message
          {subject && <span className="opacity-70 truncate max-w-[120px]">· {subject}</span>}
        </button>
      </div>
    );
  }

  const totalAttachmentSize = attachments.reduce((sum, a) => sum + a.size, 0);

  return (
    <div className="fixed bottom-4 end-4 z-50 w-[580px] max-w-[calc(100vw-2rem)] bg-background border rounded-xl shadow-2xl flex flex-col overflow-hidden"
      style={{ maxHeight: 'calc(100vh - 2rem)' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-foreground text-background rounded-t-xl">
        <span className="text-sm font-semibold">
          {replyTo ? 'Reply' : 'New Message'}
        </span>
        <div className="flex items-center gap-1">
          <button onClick={() => setMinimized(true)} className="p-1 rounded hover:bg-background/20 transition-colors" title="Minimize">
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => onOpenChange(false)} className="p-1 rounded hover:bg-background/20 transition-colors" title="Close">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* From */}
        <div className="flex items-center gap-3 px-4 py-2 border-b text-sm">
          <span className="text-muted-foreground w-10 shrink-0">From</span>
          <span className="font-medium text-foreground">
            {senderEmail ? `${senderName} <${senderEmail}>` : (
              <span className="text-destructive text-xs">Sender email not configured</span>
            )}
          </span>
        </div>

        {/* To */}
        <div className="flex items-start gap-3 px-4 py-2 border-b">
          <span className="text-muted-foreground text-sm w-10 shrink-0 mt-1.5">To</span>
          <div className="flex-1 flex flex-wrap items-center gap-1 min-h-[32px]">
            {recipients.map((r, i) => (
              <Badge key={i} variant="secondary" className="gap-1 py-0.5 pe-1 text-xs font-normal">
                {r.name ? `${r.name} <${r.email}>` : r.email}
                <button aria-label="Remove recipient" onClick={() => setRecipients(prev => prev.filter((_, idx) => idx !== i))} className="hover:text-destructive ms-0.5">
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
            <input
              ref={toInputRef}
              value={toInput}
              onChange={e => setToInput(e.target.value)}
              onKeyDown={handleToKeyDown}
              onBlur={() => { if (toInput.trim()) addRecipient(toInput, setRecipients, setToInput); }}
              placeholder={recipients.length === 0 ? "Recipients (press Enter or comma to add)" : ""}
              className="flex-1 min-w-[180px] text-sm outline-none bg-transparent py-1"
            />
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button onClick={() => setShowCc(!showCc)} className="text-xs text-muted-foreground hover:text-foreground px-1 py-1">
              Cc
            </button>
            <button
              onClick={() => excelInputRef.current?.click()}
              title="Import recipients from Excel/CSV"
              className="text-xs text-muted-foreground hover:text-foreground px-1.5 py-1 border rounded text-[11px] hover:bg-muted transition-colors"
            >
              📊 Import
            </button>
            <input ref={excelInputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleExcelImport} />
          </div>
        </div>

        {/* Cc */}
        {showCc && (
          <div className="flex items-start gap-3 px-4 py-2 border-b">
            <span className="text-muted-foreground text-sm w-10 shrink-0 mt-1.5">Cc</span>
            <div className="flex-1 flex flex-wrap items-center gap-1 min-h-[32px]">
              {ccRecipients.map((r, i) => (
                <Badge key={i} variant="secondary" className="gap-1 py-0.5 pe-1 text-xs font-normal">
                  {r.name ? `${r.name} <${r.email}>` : r.email}
                  <button aria-label="Remove CC recipient" onClick={() => setCcRecipients(prev => prev.filter((_, idx) => idx !== i))} className="hover:text-destructive ms-0.5">
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
              <input
                value={ccInput}
                onChange={e => setCcInput(e.target.value)}
                onKeyDown={handleCcKeyDown}
                onBlur={() => { if (ccInput.trim()) addRecipient(ccInput, setCcRecipients, setCcInput); }}
                placeholder="CC recipients..."
                className="flex-1 min-w-[120px] text-sm outline-none bg-transparent py-1"
              />
            </div>
          </div>
        )}

        {/* Subject */}
        <div className="border-b">
          <input
            value={subject}
            onChange={e => setSubject(e.target.value)}
            placeholder="Subject"
            maxLength={200}
            className="w-full px-4 py-2.5 text-sm font-medium outline-none bg-transparent"
          />
        </div>

        {/* Editor */}
        <div className="border-b">
          <EditorToolbar editor={editor} />
          <EditorContent editor={editor} />
        </div>

        {/* Signature */}
        {emailSignature && (
          <div className="px-4 py-2 border-b">
            <div className="text-xs text-muted-foreground border-t pt-2">
              <div className="prose prose-xs max-w-none opacity-60" dangerouslySetInnerHTML={{ __html: sanitizeHtml(emailSignature) }} />
            </div>
          </div>
        )}

        {/* Attachments */}
        {attachments.length > 0 && (
          <div className="px-4 py-2 border-b space-y-1.5">
            <p className="text-xs text-muted-foreground">{attachments.length} attachment(s) · {formatFileSize(totalAttachmentSize)}</p>
            <div className="flex flex-wrap gap-1.5">
              {attachments.map((att, i) => (
                <Badge key={i} variant="secondary" className="gap-1.5 py-1 px-2 text-xs">
                  {getFileIcon(att.type)}
                  <span className="truncate max-w-[120px]">{att.name}</span>
                  <button aria-label="Remove attachment" onClick={() => setAttachments(prev => prev.filter((_, idx) => idx !== i))} className="hover:text-destructive">
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between px-3 py-2.5 border-t bg-muted/30">
        <div className="flex items-center gap-1">
          <input type="file" ref={fileInputRef} onChange={handleFileSelect} className="hidden" multiple
            accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip" />
          <Button type="button" variant="ghost" size="sm" className="h-8 text-xs gap-1.5"
            onClick={() => fileInputRef.current?.click()}>
            <Paperclip className="h-3.5 w-3.5" />
            Attach
          </Button>
          <Button variant="ghost" size="sm" className="h-8 text-xs gap-1.5" onClick={handleAIDraft} disabled={aiGenerating}>
            {aiGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            AI Draft
          </Button>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm" className="h-8 text-xs gap-1" disabled={aiGenerating}>
                <Sparkles className="h-3.5 w-3.5" />
                Rewrite
                <ChevronDown className="h-3 w-3 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-36 p-1" align="start" side="top">
              {['professional', 'friendly', 'casual', 'urgent'].map(tone => (
                <button key={tone} onClick={() => handleAIRewrite(tone)}
                  className="w-full text-start px-3 py-1.5 text-xs rounded hover:bg-muted capitalize">
                  {tone}
                </button>
              ))}
            </PopoverContent>
          </Popover>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => onOpenChange(false)}>
            Discard
          </Button>
          <Button onClick={handleSend} disabled={sending || !senderEmail} size="sm" className="h-8 text-xs gap-1.5">
            {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            Send{recipients.length > 1 ? ` (${recipients.length})` : ''}
          </Button>
        </div>
      </div>
    </div>
  );
}
