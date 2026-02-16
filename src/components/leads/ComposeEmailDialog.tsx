import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Lead } from '@/types/crm';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { Loader2, Send } from 'lucide-react';

interface ComposeEmailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lead: Lead;
  replyTo?: { subject: string; messageId: string; threadId: string };
}

export function ComposeEmailDialog({ open, onOpenChange, lead, replyTo }: ComposeEmailDialogProps) {
  const { user } = useAuth();
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [senderEmail, setSenderEmail] = useState<string | null>(null);
  const [senderName, setSenderName] = useState<string>('');

  useEffect(() => {
    if (!user) return;
    const fetchSender = async () => {
      const { data } = await supabase
        .from('profiles')
        .select('sender_email, full_name')
        .eq('id', user.id)
        .maybeSingle();
      if (data) {
        setSenderEmail(data.sender_email || null);
        setSenderName(data.full_name);
      }
    };
    fetchSender();
  }, [user]);

  useEffect(() => {
    if (replyTo) {
      setSubject(replyTo.subject.startsWith('Re:') ? replyTo.subject : `Re: ${replyTo.subject}`);
    } else {
      setSubject('');
    }
    setBody('');
  }, [replyTo, open]);

  const handleSend = async () => {
    if (!subject.trim() || !body.trim()) {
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
      const fromAddress = `${senderName} <${senderEmail}>`;

      const { data, error } = await supabase.functions.invoke('send-email', {
        body: {
          to: lead.email,
          subject: subject.trim(),
          html: `<div style="font-family: Arial, sans-serif; white-space: pre-wrap;">${body.replace(/\n/g, '<br/>')}</div>`,
          text: body.trim(),
          from: fromAddress,
          leadId: lead.id,
          inReplyTo: replyTo?.messageId,
          threadId: replyTo?.threadId,
        },
      });

      if (error) throw error;

      toast.success('Email sent successfully');
      onOpenChange(false);
      setSubject('');
      setBody('');
    } catch (err) {
      console.error('Error sending email:', err);
      toast.error(err instanceof Error ? err.message : 'Failed to send email');
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>{replyTo ? 'Reply' : 'Compose Email'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">From</Label>
            <p className="text-sm font-medium">
              {senderEmail ? `${senderName} <${senderEmail}>` : 'Not configured'}
            </p>
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">To</Label>
            <p className="text-sm font-medium">{lead.email || 'No email'}</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="email-subject">Subject</Label>
            <Input
              id="email-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Email subject"
              maxLength={200}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="email-body">Message</Label>
            <Textarea
              id="email-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your message..."
              rows={8}
              maxLength={10000}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleSend} disabled={sending || !senderEmail}>
              {sending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Send className="h-4 w-4 mr-2" />
              )}
              Send
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
