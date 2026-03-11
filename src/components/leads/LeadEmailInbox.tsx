import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Lead } from '@/types/crm';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { Mail, Send, Inbox, Loader2, Reply, Forward, Eye, CheckCircle2, AlertTriangle, MousePointerClick } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { ResponsiveEmailHtml } from '@/components/email/ResponsiveEmailHtml';

interface Email {
  id: string;
  from_address: string;
  from_name: string | null;
  to_address: string;
  to_name: string | null;
  subject: string;
  body_html: string | null;
  body_text: string | null;
  direction: string;
  status: string;
  created_at: string;
  resend_message_id: string | null;
  thread_id: string | null;
  delivered_at?: string | null;
  opened_at?: string | null;
  clicked_at?: string | null;
  bounced_at?: string | null;
}

interface LeadEmailInboxProps {
  lead: Lead;
  onCompose: () => void;
  onReply: (email: Email) => void;
  onForward?: (email: Email) => void;
}

export function LeadEmailInbox({ lead, onCompose, onReply, onForward }: LeadEmailInboxProps) {
  const [emails, setEmails] = useState<Email[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEmail, setSelectedEmail] = useState<Email | null>(null);

  const fetchEmails = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('emails')
      .select('*')
      .eq('lead_id', lead.id)
      .order('created_at', { ascending: false });

    if (!error && data) {
      setEmails(data as unknown as Email[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchEmails();

    // Subscribe to realtime updates
    const channel = supabase
      .channel(`emails-${lead.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'emails', filter: `lead_id=eq.${lead.id}` },
        () => fetchEmails()
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [lead.id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (selectedEmail) {
    return (
      <div className="space-y-4 p-4">
        <Button variant="ghost" size="sm" onClick={() => setSelectedEmail(null)}>
          ← Back to inbox
        </Button>
        <div className="space-y-2">
          <h3 className="font-semibold">{selectedEmail.subject}</h3>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Badge variant={selectedEmail.direction === 'outbound' ? 'default' : 'secondary'} className="text-xs">
              {selectedEmail.direction === 'outbound' ? 'Sent' : 'Received'}
            </Badge>
            <span>{selectedEmail.direction === 'outbound' ? `To: ${selectedEmail.to_address}` : `From: ${selectedEmail.from_address}`}</span>
            <span>·</span>
            <span>{format(new Date(selectedEmail.created_at), 'MMM d, yyyy h:mm a')}</span>
          </div>
        </div>
        <div className="border rounded-lg p-4 bg-muted/30 overflow-x-auto">
          {selectedEmail.body_html ? (
            <ResponsiveEmailHtml
              html={selectedEmail.body_html}
              className="prose-sm dark:prose-invert"
            />
          ) : (
            <p className="text-sm whitespace-pre-wrap">{selectedEmail.body_text}</p>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => onReply(selectedEmail)} className="gap-2">
            <Reply className="h-4 w-4" />
            Reply
          </Button>
          {onForward && (
            <Button variant="outline" size="sm" onClick={() => onForward(selectedEmail)} className="gap-2">
              <Forward className="h-4 w-4" />
              Forward
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-4 pt-4">
        <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-2">
          <Mail className="h-4 w-4" />
          Emails ({emails.length})
        </h3>
        <Button size="sm" onClick={onCompose} className="gap-2" disabled={!lead.email}>
          <Send className="h-4 w-4" />
          Compose
        </Button>
      </div>

      <ScrollArea className="h-[400px]">
        {emails.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center px-4">
            <Inbox className="h-12 w-12 text-muted-foreground/30 mb-3" />
            <p className="text-sm text-muted-foreground">No emails yet</p>
            {lead.email && (
              <Button variant="outline" size="sm" className="mt-4 gap-2" onClick={onCompose}>
                <Send className="h-4 w-4" />
                Send first email
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-1 px-4 pb-4">
            {emails.map((email) => (
              <button
                key={email.id}
                onClick={() => setSelectedEmail(email)}
                className={cn(
                  'w-full text-left p-3 rounded-lg border hover:bg-muted/50 transition-colors',
                  'flex items-start gap-3'
                )}
              >
                <div className={cn(
                  'mt-1 h-2 w-2 rounded-full shrink-0',
                  email.direction === 'outbound' ? 'bg-primary' : 'bg-accent'
                )} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium truncate">
                      {email.direction === 'outbound' ? `To: ${email.to_address}` : `From: ${email.from_name || email.from_address}`}
                    </span>
                    <span className="text-xs text-muted-foreground shrink-0 flex items-center gap-1">
                      {email.direction === 'outbound' && (
                        <>
                          {email.bounced_at ? (
                            <AlertTriangle className="h-3 w-3 text-destructive" />
                          ) : email.clicked_at ? (
                            <MousePointerClick className="h-3 w-3 text-primary" />
                          ) : email.opened_at ? (
                            <Eye className="h-3 w-3 text-primary/70" />
                          ) : email.delivered_at ? (
                            <CheckCircle2 className="h-3 w-3 text-muted-foreground" />
                          ) : null}
                        </>
                      )}
                      {format(new Date(email.created_at), 'MMM d')}
                    </span>
                  </div>
                  <p className="text-sm truncate">{email.subject}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {email.body_text?.substring(0, 80) || 'No preview'}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </ScrollArea>
    </div>
  );
}
