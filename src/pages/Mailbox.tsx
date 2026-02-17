import { useState, useEffect, useCallback } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Mail, Inbox, Send, Reply, ArrowLeft, Search, RefreshCw, Eye, CheckCircle2, AlertTriangle, MousePointerClick } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { Link } from 'react-router-dom';

interface EmailRow {
  id: string;
  lead_id: string;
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
  read_at: string | null;
  sent_by: string | null;
  delivered_at: string | null;
  opened_at: string | null;
  clicked_at: string | null;
  bounced_at: string | null;
}

interface EmailWithLead extends EmailRow {
  lead_name?: string;
}

export default function Mailbox() {
  const { user } = useAuth();
  const [emails, setEmails] = useState<EmailWithLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEmail, setSelectedEmail] = useState<EmailWithLead | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'inbox' | 'sent'>('all');
  const [userEmail, setUserEmail] = useState<string | null>(null);

  // Fetch user's sender email from profile
  useEffect(() => {
    if (!user) return;
    supabase
      .from('profiles')
      .select('sender_email, email')
      .eq('id', user.id)
      .single()
      .then(({ data }) => {
        setUserEmail(data?.sender_email || data?.email || user.email || null);
      });
  }, [user]);

  const fetchEmails = useCallback(async () => {
    if (!user) return;
    setLoading(true);

    // Fetch all emails the user has access to (RLS handles permissions)
    const { data, error } = await supabase
      .from('emails')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data) {
      // Fetch lead names for all unique lead_ids
      const leadIds = [...new Set(data.map((e: any) => e.lead_id))];
      const { data: leads } = await supabase
        .from('leads')
        .select('id, full_name')
        .in('id', leadIds);

      const leadMap = new Map(leads?.map((l: any) => [l.id, l.full_name]) || []);

      const enriched: EmailWithLead[] = (data as any[]).map((e) => ({
        ...e,
        lead_name: leadMap.get(e.lead_id) || 'Unknown Lead',
      }));

      setEmails(enriched);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    fetchEmails();

    // Realtime subscription
    const channel = supabase
      .channel('mailbox-emails')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'emails' }, () => {
        fetchEmails();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [fetchEmails]);

  // Mark email as read
  const markAsRead = async (email: EmailWithLead) => {
    if (email.direction === 'inbound' && !email.read_at) {
      await supabase
        .from('emails')
        .update({ read_at: new Date().toISOString() })
        .eq('id', email.id);
    }
    setSelectedEmail(email);
  };

  const filteredEmails = emails.filter((e) => {
    if (filter === 'inbox' && e.direction !== 'inbound') return false;
    if (filter === 'sent' && e.direction !== 'outbound') return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        e.subject.toLowerCase().includes(q) ||
        e.from_address.toLowerCase().includes(q) ||
        e.to_address.toLowerCase().includes(q) ||
        e.lead_name?.toLowerCase().includes(q) ||
        e.body_text?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const unreadCount = emails.filter((e) => e.direction === 'inbound' && !e.read_at).length;

  if (selectedEmail) {
    return (
      <AppLayout pageTitle="Mailbox">
        <div className="max-w-4xl mx-auto space-y-4">
          <Button variant="ghost" size="sm" onClick={() => setSelectedEmail(null)} className="gap-2">
            <ArrowLeft className="h-4 w-4" />
            Back to inbox
          </Button>

          <div className="bg-card border rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold">{selectedEmail.subject}</h2>
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <Badge variant={selectedEmail.direction === 'outbound' ? 'default' : 'secondary'} className="text-xs">
                    {selectedEmail.direction === 'outbound' ? 'Sent' : 'Received'}
                  </Badge>
                  <span>
                    {selectedEmail.direction === 'outbound'
                      ? `To: ${selectedEmail.to_address}`
                      : `From: ${selectedEmail.from_name || selectedEmail.from_address}`}
                  </span>
                  <span>·</span>
                  <span>{format(new Date(selectedEmail.created_at), 'MMM d, yyyy h:mm a')}</span>
                </div>
              </div>
              <Link to={`/leads/${selectedEmail.lead_id}`}>
                <Badge variant="outline" className="cursor-pointer hover:bg-muted">
                  {selectedEmail.lead_name}
                </Badge>
              </Link>
            </div>

            <div className="border rounded-lg p-4 bg-muted/30 min-h-[200px]">
              {selectedEmail.body_html ? (
                <div
                  className="prose prose-sm max-w-none dark:prose-invert"
                  dangerouslySetInnerHTML={{ __html: selectedEmail.body_html }}
                />
              ) : (
                <p className="text-sm whitespace-pre-wrap">{selectedEmail.body_text || 'No content'}</p>
              )}
            </div>
          </div>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout pageTitle="Mailbox">
      <div className="max-w-5xl mx-auto space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Mailbox</h1>
            <p className="text-sm text-muted-foreground">
              {userEmail ? `Emails for ${userEmail}` : 'Your email inbox'}
              {unreadCount > 0 && ` · ${unreadCount} unread`}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={fetchEmails} className="gap-2">
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>

        {/* Filters & Search */}
        <div className="flex items-center gap-3">
          <div className="flex gap-1 bg-muted rounded-lg p-1">
            {(['all', 'inbox', 'sent'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn(
                  'px-3 py-1.5 rounded-md text-sm font-medium transition-colors capitalize',
                  filter === f ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {f}
                {f === 'inbox' && unreadCount > 0 && (
                  <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs text-primary-foreground">
                    {unreadCount}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search emails..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        {/* Email List */}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : filteredEmails.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Inbox className="h-16 w-16 text-muted-foreground/20 mb-4" />
            <p className="text-muted-foreground">No emails found</p>
          </div>
        ) : (
          <div className="bg-card border rounded-xl divide-y">
            {filteredEmails.map((email) => (
              <button
                key={email.id}
                onClick={() => markAsRead(email)}
                className={cn(
                  'w-full text-left px-4 py-3 hover:bg-muted/50 transition-colors flex items-start gap-3',
                  email.direction === 'inbound' && !email.read_at && 'bg-primary/5'
                )}
              >
                <div className={cn(
                  'mt-2 h-2.5 w-2.5 rounded-full shrink-0',
                  email.direction === 'outbound' ? 'bg-primary' : 'bg-accent',
                  email.direction === 'inbound' && !email.read_at && 'ring-2 ring-primary/30'
                )} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={cn(
                        'text-sm truncate',
                        email.direction === 'inbound' && !email.read_at ? 'font-semibold' : 'font-medium'
                      )}>
                        {email.direction === 'outbound'
                          ? `To: ${email.to_address}`
                          : `From: ${email.from_name || email.from_address}`}
                      </span>
                      <Badge variant="outline" className="text-[10px] shrink-0">
                        {email.lead_name}
                      </Badge>
                    </div>
                    <span className="text-xs text-muted-foreground shrink-0 flex items-center gap-1.5">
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
                      {format(new Date(email.created_at), 'MMM d, h:mm a')}
                    </span>
                  </div>
                  <p className={cn(
                    'text-sm truncate',
                    email.direction === 'inbound' && !email.read_at ? 'font-medium' : ''
                  )}>
                    {email.subject}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {email.body_text?.substring(0, 100) || 'No preview'}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
