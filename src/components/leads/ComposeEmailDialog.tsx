import { useState, useEffect, useRef, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Lead } from '@/types/crm';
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
  Loader2,
  Send,
  Paperclip,
  X,
  FileIcon,
  ImageIcon,
  FileText,
  Sparkles,
  Clock,
} from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { sanitizeHtml } from '@/lib/sanitizeHtml';

interface ComposeEmailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lead: Lead;
  replyTo?: { subject: string; messageId: string; threadId: string };
  forwardBody?: { subject: string; html: string; text: string; originalFrom: string; originalTo: string; originalDate: string };
}

interface Attachment {
  file: File;
  name: string;
  size: number;
  type: string;
  uploading?: boolean;
  url?: string;
}

const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024; // 10MB per file
const MAX_TOTAL_SIZE = 25 * 1024 * 1024; // 25MB total

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(type: string) {
  if (type.startsWith('image/')) return <ImageIcon className="h-4 w-4" />;
  if (type.includes('pdf')) return <FileText className="h-4 w-4" />;
  return <FileIcon className="h-4 w-4" />;
}

export function ComposeEmailDialog({ open, onOpenChange, lead, replyTo, forwardBody }: ComposeEmailDialogProps) {
  const { user } = useAuth();
  const [subject, setSubject] = useState('');
  const [sending, setSending] = useState(false);
  const [senderEmail, setSenderEmail] = useState<string | null>(null);
  const [senderName, setSenderName] = useState('');
  const [emailSignature, setEmailSignature] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [sendMode, setSendMode] = useState<'now' | 'scheduled'>('now');
  const [scheduleDate, setScheduleDate] = useState<Date>();
  const [scheduleTime, setScheduleTime] = useState('09:00');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
      }),
      LinkExtension.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: 'text-primary underline cursor-pointer',
        },
      }),
      Placeholder.configure({
        placeholder: 'Write your message...',
      }),
      UnderlineExtension,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
    ],
    content: '',
    editorProps: {
      attributes: {
        class: 'prose prose-sm max-w-none min-h-[200px] p-3 focus:outline-none',
      },
    },
  });

  useEffect(() => {
    if (!user) return;
    const fetchSender = async () => {
      const { data } = await supabase
        .from('profiles')
        .select('sender_email, full_name, email_signature')
        .eq('id', user.id)
        .maybeSingle();
      if (data) {
        setSenderEmail(data.sender_email || null);
        setSenderName(data.full_name);
        setEmailSignature((data as any).email_signature || null);
      }
    };
    fetchSender();
  }, [user]);

  useEffect(() => {
    if (forwardBody) {
      const fwdSubject = forwardBody.subject.startsWith('Fwd:') ? forwardBody.subject : `Fwd: ${forwardBody.subject}`;
      setSubject(fwdSubject);
      const fwdHeader = `<br/><br/>---------- Forwarded message ----------<br/>From: ${forwardBody.originalFrom}<br/>Date: ${forwardBody.originalDate}<br/>Subject: ${forwardBody.subject}<br/>To: ${forwardBody.originalTo}<br/><br/>`;
      const fwdContent = forwardBody.html || forwardBody.text?.replace(/\n/g, '<br/>') || '';
      editor?.commands.setContent(fwdHeader + fwdContent);
    } else if (replyTo) {
      setSubject(replyTo.subject.startsWith('Re:') ? replyTo.subject : `Re: ${replyTo.subject}`);
      editor?.commands.setContent('');
    } else {
      setSubject('');
      editor?.commands.setContent('');
    }
    setAttachments([]);
  }, [replyTo, forwardBody, open, editor]);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const currentTotal = attachments.reduce((sum, a) => sum + a.size, 0);

    for (const file of files) {
      if (file.size > MAX_ATTACHMENT_SIZE) {
        toast.error(`${file.name} exceeds 10MB limit`);
        continue;
      }
      if (currentTotal + file.size > MAX_TOTAL_SIZE) {
        toast.error('Total attachment size exceeds 25MB');
        break;
      }
      setAttachments(prev => [...prev, {
        file,
        name: file.name,
        size: file.size,
        type: file.type,
      }]);
    }
    // Reset input
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [attachments]);

  const removeAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };

  const handleAIDraft = async () => {
    setAiGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke('ai-email-draft', {
        body: { leadId: lead.id, action: 'draft', tone: 'professional' },
      });
      if (error) throw error;
      if (data?.data?.subject && !replyTo) setSubject(data.data.subject);
      if (data?.data?.html) editor?.commands.setContent(data.data.html);
      toast.success('AI draft generated!');
    } catch (err) {
      toast.error('Failed to generate AI draft');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleAIRewrite = async (tone: string) => {
    const content = editor?.getHTML() || '';
    if (!content.trim()) {
      toast.error('Write something first, then rewrite');
      return;
    }
    setAiGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke('ai-email-draft', {
        body: { leadId: lead.id, action: 'rewrite', existingContent: content, tone },
      });
      if (error) throw error;
      if (data?.data?.html) editor?.commands.setContent(data.data.html);
      toast.success(`Rewritten with ${tone} tone`);
    } catch (err) {
      toast.error('Failed to rewrite');
    } finally {
      setAiGenerating(false);
    }
  };

  const uploadAttachments = async (): Promise<{ name: string; url: string; size: number; content_type: string }[]> => {
    const uploaded: { name: string; url: string; size: number; content_type: string }[] = [];
    for (const attachment of attachments) {
      const timestamp = Date.now();
      const safeName = attachment.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${user!.id}/${timestamp}_${safeName}`;

      const { data, error } = await supabase.storage
        .from('email-attachments')
        .upload(path, attachment.file);

      if (error) {
        console.error('Upload error:', error);
        toast.error(`Failed to upload ${attachment.name}`);
        continue;
      }

      const { data: urlData } = supabase.storage
        .from('email-attachments')
        .getPublicUrl(data.path);

      uploaded.push({
        name: attachment.name,
        url: urlData.publicUrl,
        size: attachment.size,
        content_type: attachment.type || 'application/octet-stream',
      });
    }
    return uploaded;
  };

  const handleSend = async () => {
    const bodyHtml = editor?.getHTML() || '';
    const bodyText = editor?.getText() || '';

    if (!subject.trim() || !bodyText.trim()) {
      toast.error('Subject and message are required');
      return;
    }
    if (!lead.email) {
      toast.error('This lead has no email address');
      return;
    }
    if (!senderEmail) {
      toast.error('Your sender email is not configured. Contact an admin.');
      return;
    }

    setSending(true);
    try {
      // Upload attachments first
      let uploadedAttachments: { name: string; url: string; size: number; content_type: string }[] = [];
      if (attachments.length > 0) {
        uploadedAttachments = await uploadAttachments();
      }

      // Build HTML with signature
      let fullHtml = `<div style="font-family: Arial, sans-serif;">${bodyHtml}</div>`;
      
      if (emailSignature) {
        fullHtml += `<br/><div style="border-top: 1px solid #e5e7eb; padding-top: 12px; margin-top: 16px; font-family: Arial, sans-serif; font-size: 13px; color: #6b7280;">${emailSignature}</div>`;
      }

      // Add attachment links to email body
      if (uploadedAttachments.length > 0) {
        fullHtml += `<br/><div style="border-top: 1px solid #e5e7eb; padding-top: 12px; margin-top: 8px;">`;
        fullHtml += `<p style="font-size: 13px; color: #6b7280; margin-bottom: 8px;">📎 Attachments:</p>`;
        for (const attachment of uploadedAttachments) {
          fullHtml += `<p style="margin: 4px 0;"><a href="${attachment.url}" style="color: #2563eb; text-decoration: underline; font-size: 13px;">${attachment.name}</a> (${formatFileSize(attachment.size)})</p>`;
        }
        fullHtml += `</div>`;
      }

      const fromAddress = `${senderName} <${senderEmail}>`;

      const { error } = await supabase.functions.invoke('send-email', {
        body: {
          to: lead.email,
          subject: subject.trim(),
          html: fullHtml,
          text: bodyText,
          from: fromAddress,
          leadId: lead.id,
          attachments: uploadedAttachments,
          inReplyTo: replyTo?.messageId,
          threadId: replyTo?.threadId,
        },
      });

      if (error) throw error;

      toast.success('Email sent successfully');
      onOpenChange(false);
      setSubject('');
      editor?.commands.setContent('');
      setAttachments([]);
    } catch (err) {
      console.error('Error sending email:', err);
      toast.error(err instanceof Error ? err.message : 'Failed to send email');
    } finally {
      setSending(false);
    }
  };

  const totalAttachmentSize = attachments.reduce((sum, a) => sum + a.size, 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[700px] max-h-[90vh] flex flex-col p-0 gap-0">
        <DialogHeader className="px-6 pt-6 pb-4">
          <DialogTitle>{replyTo ? 'Reply' : 'Compose Email'}</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 space-y-3">
          {/* From / To */}
          <div className="flex items-center gap-3 text-sm">
            <span className="text-muted-foreground w-12">From</span>
            <span className="font-medium">
              {senderEmail ? `${senderName} <${senderEmail}>` : (
                <span className="text-destructive">Not configured</span>
              )}
            </span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-muted-foreground w-12">To</span>
            <span className="font-medium">{lead.email || 'No email'}</span>
          </div>

          <Separator />

          {/* Subject */}
          <Input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            className="border-0 border-b rounded-none px-0 focus-visible:ring-0 text-base font-medium"
            maxLength={200}
          />

          {/* Rich Text Editor */}
          <div className="border rounded-lg overflow-hidden">
            <EditorToolbar editor={editor} />
            <EditorContent editor={editor} />
          </div>

          {/* Signature Preview */}
          {emailSignature && (
            <div className="text-xs text-muted-foreground border-t pt-2 mt-2">
              <p className="mb-1 font-medium">Signature:</p>
              <div
                className="prose prose-xs max-w-none"
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(emailSignature) }}
              />
            </div>
          )}

          {/* Attachments */}
          {attachments.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">
                  Attachments ({attachments.length}) · {formatFileSize(totalAttachmentSize)}
                </Label>
              </div>
              <div className="flex flex-wrap gap-2">
                {attachments.map((att, i) => (
                  <Badge
                    key={i}
                    variant="secondary"
                    className="gap-1.5 py-1.5 px-3 max-w-[200px]"
                  >
                    {getFileIcon(att.type)}
                    <span className="truncate text-xs">{att.name}</span>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      ({formatFileSize(att.size)})
                    </span>
                    <button aria-label="Remove attachment"
                      onClick={() => removeAttachment(i)}
                      className="ms-1 hover:text-destructive"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Action Bar */}
        <div className="flex items-center justify-between px-6 py-4 border-t bg-muted/30">
          <div className="flex items-center gap-2">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelect}
              className="hidden"
              multiple
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip className="h-4 w-4 me-1" />
              Attach
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleAIDraft}
              disabled={aiGenerating}
            >
              {aiGenerating ? <Loader2 className="h-4 w-4 me-1 animate-spin" /> : <Sparkles className="h-4 w-4 me-1" />}
              AI Draft
            </Button>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="sm" disabled={aiGenerating}>
                  <Sparkles className="h-4 w-4 me-1" />
                  Rewrite
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-40 p-1" align="start">
                {['professional', 'friendly', 'casual', 'urgent'].map(tone => (
                  <button
                    key={tone}
                    onClick={() => handleAIRewrite(tone)}
                    className="w-full text-start px-3 py-1.5 text-sm rounded hover:bg-muted capitalize"
                  >
                    {tone}
                  </button>
                ))}
              </PopoverContent>
            </Popover>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Discard
            </Button>
            <Button onClick={handleSend} disabled={sending || !senderEmail} size="sm">
              {sending ? (
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
              ) : (
                <Send className="h-4 w-4 me-2" />
              )}
              Send
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
