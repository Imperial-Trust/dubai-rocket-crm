import { useState, useEffect, useCallback, useRef } from 'react';
import { useRealtimeTable } from '@/hooks/useRealtimeTable';
import { useVisibleInterval } from '@/hooks/useVisibleInterval';
import { applyRowChange, applyRowChanges, asUpdates, incompleteIds, type RowChange } from '@/lib/realtimeMerge';
import { AppLayout } from '@/components/layout/AppLayout';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Checkbox } from '@/components/ui/checkbox';
import { StandaloneComposeDialog } from '@/components/email/StandaloneComposeDialog';
import { Link } from 'react-router-dom';
import { format, isToday, isYesterday, isThisYear, startOfDay } from 'date-fns';
import { cn } from '@/lib/utils';
import { ResponsiveEmailHtml } from '@/components/email/ResponsiveEmailHtml';
import { toast } from 'sonner';
import { useIsMobile } from '@/hooks/use-mobile';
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
  Loader2, Inbox, Send, RefreshCw, Search,
  Pencil, Reply, Eye, CheckCircle2, AlertTriangle, MousePointerClick,
  Mail, ChevronRight, User, Trash2, MailOpen, MailCheck, ArrowLeft,
  Paperclip, Download, Forward,
} from 'lucide-react';

interface AttachmentMeta {
  name: string;
  /** Path in the private email-attachments bucket (new emails). */
  path?: string;
  /** Public URL (emails stored before the bucket became private). */
  url?: string;
  size?: number;
  content_type?: string;
}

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
  in_reply_to: string | null;
  attachments: AttachmentMeta[] | null;
}

interface EmailWithLead extends EmailRow {
  lead_name?: string;
}

type Folder = 'inbox' | 'sent' | 'all';

/** The mailbox shows the newest emails, up to this many. */
const MAILBOX_LIMIT = 500;
const newestFirst = (a: EmailWithLead, b: EmailWithLead) => b.created_at.localeCompare(a.created_at);

function formatEmailDate(dateStr: string) {
  const d = new Date(dateStr);
  if (isToday(d)) return format(d, 'h:mm a');
  if (isYesterday(d)) return 'Yesterday';
  return format(d, 'MMM d');
}

function formatDateSeparator(dateStr: string) {
  const d = new Date(dateStr);
  if (isToday(d)) return 'Today';
  if (isYesterday(d)) return 'Yesterday';
  if (isThisYear(d)) return format(d, 'MMMM d');
  return format(d, 'MMMM d, yyyy');
}

function getDateKey(dateStr: string) {
  return startOfDay(new Date(dateStr)).toISOString();
}

function DateSeparator({ label }: { label: string }) {
  return (
    <div className="sticky top-0 z-10 flex items-center gap-3 px-4 py-1.5 bg-muted/60 backdrop-blur-sm border-b">
      <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">{label}</span>
      <div className="flex-1 h-px bg-border" />
    </div>
  );
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getStatusIcon(email: EmailWithLead) {
  if (email.direction !== 'outbound') return null;
  if (email.bounced_at) return <span title="Bounced"><AlertTriangle className="h-3 w-3 text-destructive" /></span>;
  if (email.clicked_at) return <span title="Clicked"><MousePointerClick className="h-3 w-3 text-primary" /></span>;
  if (email.opened_at) return <span title="Opened"><Eye className="h-3 w-3 text-primary/70" /></span>;
  if (email.delivered_at) return <span title="Delivered"><CheckCircle2 className="h-3 w-3 text-muted-foreground" /></span>;
  return null;
}

export default function Mailbox() {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const [emails, setEmails] = useState<EmailWithLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEmail, setSelectedEmail] = useState<EmailWithLead | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [folder, setFolder] = useState<Folder>('inbox');
  const [composeOpen, setComposeOpen] = useState(false);
  const [replyData, setReplyData] = useState<any>(null);
  const [forwardData, setForwardData] = useState<any>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [senderEmail, setSenderEmail] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<'selected' | 'single' | null>(null);

  useEffect(() => {
    if (!user) return;
    supabase.from('profiles').select('sender_email, email').eq('id', user.id).single()
      .then(({ data }) => {
        const email = data?.sender_email || data?.email || user.email || null;
        setUserEmail(email);
        setSenderEmail(data?.sender_email || null);
      });
  }, [user]);

  // Lead names already read, so a new email only reads the name of a lead not seen yet.
  const leadNames = useRef(new Map<string, string>());

  const loadEmails = useCallback(async (quiet: boolean) => {
    if (!user) return;
    if (!quiet) setLoading(true);
    const { data, error } = await supabase
      .from('emails')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(MAILBOX_LIMIT);

    if (!error && data) {
      const leadIds = [...new Set((data as any[]).map((e) => e.lead_id).filter(Boolean))];
      if (leadIds.length > 0) {
        const { data: leads } = await supabase.from('leads').select('id, full_name').in('id', leadIds);
        leads?.forEach((l: any) => leadNames.current.set(l.id, l.full_name));
      }
      const enriched: EmailWithLead[] = (data as any[]).map((e) => ({
        ...e,
        lead_name: leadNames.current.get(e.lead_id) || undefined,
      }));
      setEmails(enriched);
    }
    setLoading(false);
  }, [user]);
  const fetchEmails = useCallback(() => loadEmails(false), [loadEmails]);
  const reloadQuietly = useCallback(() => loadEmails(true), [loadEmails]);

  useEffect(() => { fetchEmails(); }, [fetchEmails]);

  // Patch the emails that changed instead of reloading the newest 500 on every change.
  const applyEmailChanges = useCallback((changes: RowChange<EmailWithLead>[]) => {
    const withNames = changes.map((c) => (c.type === 'DELETE' || !c.new.lead_id ? c : { ...c, new: { ...c.new, lead_name: leadNames.current.get(c.new.lead_id) } }));
    setEmails((prev) => applyRowChanges(prev, withNames, { sort: newestFirst, limit: MAILBOX_LIMIT }));
    setSelectedEmail((prev) => (prev ? applyRowChange(prev, withNames) : prev));
  }, []);
  useRealtimeTable<EmailWithLead>({
    table: 'emails', enabled: !!user, onResync: reloadQuietly,
    onChanges: async (ch) => {
      applyEmailChanges(ch);
      // Realtime leaves out large values (email bodies) once a change is too big: read those rows.
      const ids = incompleteIds(ch);
      const missingLeads = [...new Set(ch.flatMap((c) => (c.type !== 'DELETE' && c.new.lead_id && !leadNames.current.has(c.new.lead_id) ? [c.new.lead_id] : [])))];
      const [rows, leads] = await Promise.all([
        ids.length ? supabase.from('emails').select('*').in('id', ids) : Promise.resolve({ data: [] as unknown[] }),
        missingLeads.length ? supabase.from('leads').select('id, full_name').in('id', missingLeads) : Promise.resolve({ data: [] as unknown[] }),
      ]);
      (leads.data as { id: string; full_name: string }[] | null)?.forEach((l) => leadNames.current.set(l.id, l.full_name));
      if (rows.data?.length) applyEmailChanges(asUpdates(rows.data as EmailWithLead[]));
      if (missingLeads.length) {
        // Show the lead names that were just read.
        const name = (e: EmailWithLead) => (e.lead_id && !e.lead_name && leadNames.current.has(e.lead_id) ? { ...e, lead_name: leadNames.current.get(e.lead_id) } : e);
        setEmails((prev) => prev.map(name));
        setSelectedEmail((prev) => (prev ? name(prev) : prev));
      }
    },
  });
  // Safety net, because Realtime can drop events: a quiet reload while the tab is visible.
  useVisibleInterval(reloadQuietly, user ? 120_000 : null);

  const markAsRead = async (email: EmailWithLead) => {
    if (email.direction === 'inbound' && !email.read_at) {
      const now = new Date().toISOString();
      await supabase.from('emails').update({ read_at: now }).eq('id', email.id);
      setEmails(prev => prev.map(e => e.id === email.id ? { ...e, read_at: now } : e));
    }
    setSelectedEmail(email);
  };

  const filteredEmails = emails.filter((e) => {
    if (folder === 'inbox' && e.direction !== 'inbound') return false;
    if (folder === 'sent' && e.direction !== 'outbound') return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        e.subject.toLowerCase().includes(q) ||
        e.from_address.toLowerCase().includes(q) ||
        e.to_address.toLowerCase().includes(q) ||
        (e.lead_name?.toLowerCase().includes(q) ?? false) ||
        (e.body_text?.toLowerCase().includes(q) ?? false)
      );
    }
    return true;
  });

  const unreadCount = emails.filter((e) => e.direction === 'inbound' && !e.read_at).length;

  const folders: { id: Folder; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'inbox', label: 'Inbox', icon: <Inbox className="h-4 w-4" />, count: unreadCount || undefined },
    { id: 'sent', label: 'Sent', icon: <Send className="h-4 w-4" /> },
    { id: 'all', label: 'All Mail', icon: <Mail className="h-4 w-4" /> },
  ];

  const handleReply = (email: EmailWithLead) => {
    setReplyData({
      subject: email.subject,
      messageId: email.resend_message_id || email.id,
      threadId: email.thread_id || email.id,
      toAddress: email.direction === 'inbound' ? email.from_address : email.to_address,
      leadId: email.lead_id,
    });
    setComposeOpen(true);
  };

  const handleCompose = () => {
    setReplyData(null);
    setForwardData(null);
    setComposeOpen(true);
  };

  const handleForward = (email: EmailWithLead) => {
    setReplyData(null);
    setForwardData({
      subject: email.subject,
      html: email.body_html || '',
      text: email.body_text || '',
      originalFrom: email.from_name ? `${email.from_name} <${email.from_address}>` : email.from_address,
      originalTo: email.to_name ? `${email.to_name} <${email.to_address}>` : email.to_address,
      originalDate: format(new Date(email.created_at), "MMM d, yyyy 'at' h:mm a"),
    });
    setComposeOpen(true);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredEmails.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredEmails.map(e => e.id)));
    }
  };

  const clearSelection = () => setSelectedIds(new Set());

  const handleBulkMarkRead = async () => {
    const ids = [...selectedIds];
    await supabase.from('emails').update({ read_at: new Date().toISOString() }).in('id', ids);
    setEmails(prev => prev.map(e => ids.includes(e.id) ? { ...e, read_at: new Date().toISOString() } : e));
    toast.success(`Marked ${ids.length} email(s) as read`);
    clearSelection();
  };

  const handleBulkMarkUnread = async () => {
    const ids = [...selectedIds];
    await supabase.from('emails').update({ read_at: null }).in('id', ids);
    setEmails(prev => prev.map(e => ids.includes(e.id) ? { ...e, read_at: null } : e));
    toast.success(`Marked ${ids.length} email(s) as unread`);
    clearSelection();
  };

  const confirmDelete = (target: 'selected' | 'single') => {
    setDeleteTarget(target);
    setDeleteConfirmOpen(true);
  };

  const executeDelete = async () => {
    const ids = deleteTarget === 'single' && selectedEmail
      ? [selectedEmail.id]
      : [...selectedIds];

    if (ids.length === 0) return;

    const { error } = await supabase.from('emails').delete().in('id', ids);
    if (error) {
      toast.error('Failed to delete emails');
    } else {
      setEmails(prev => prev.filter(e => !ids.includes(e.id)));
      if (deleteTarget === 'single' || (selectedEmail && ids.includes(selectedEmail.id))) {
        setSelectedEmail(null);
      }
      clearSelection();
      toast.success(`Deleted ${ids.length} email(s)`);
    }
    setDeleteConfirmOpen(false);
    setDeleteTarget(null);
  };

  const hasSelection = selectedIds.size > 0;

  // ── Mobile: show detail view when email is selected ──
  const showMobileDetail = isMobile && selectedEmail;
  const showMobileList = isMobile && !selectedEmail;

  // Attachments live in a private bucket: open them through a short-lived signed link.
  const openAttachment = async (path: string) => {
    const win = window.open('', '_blank');
    const { data, error } = await supabase.storage.from('email-attachments').createSignedUrl(path, 300);
    if (error || !data?.signedUrl) {
      win?.close();
      toast.error('Could not open this attachment');
      return;
    }
    if (win) win.location.href = data.signedUrl; else window.location.href = data.signedUrl;
  };

  // ── Render attachment list ──
  const renderAttachments = (attachments: AttachmentMeta[] | null) => {
    if (!attachments || attachments.length === 0) return null;
    return (
      <div className="mt-4 border rounded-lg p-3">
        <div className="flex items-center gap-2 mb-2 text-sm font-medium text-foreground">
          <Paperclip className="h-4 w-4" />
          {attachments.length} Attachment{attachments.length > 1 ? 's' : ''}
        </div>
        <div className="space-y-2">
          {attachments.map((att, i) => (
            <a
              key={i}
              href={att.url ?? '#'}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => { if (att.path) { e.preventDefault(); void openAttachment(att.path); } }}
              className="flex items-center gap-3 p-2 rounded-md hover:bg-muted/50 transition-colors border"
            >
              <Download className="h-4 w-4 text-muted-foreground shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{att.name}</p>
                {att.size && <p className="text-xs text-muted-foreground">{formatFileSize(att.size)}</p>}
              </div>
            </a>
          ))}
        </div>
      </div>
    );
  };

  // ── Email Detail Component ──
  const renderEmailDetail = () => {
    if (!selectedEmail) return null;
    return (
      <div className="flex-1 flex flex-col bg-background overflow-hidden">
        <div className="flex items-center justify-between px-4 md:px-6 py-3 md:py-4 border-b shrink-0 gap-2">
          {isMobile && (
            <Button aria-label="Back to inbox" variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => setSelectedEmail(null)}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
          )}
          <div className="flex-1 min-w-0">
            <h2 className="text-sm md:text-base font-semibold truncate">{selectedEmail.subject}</h2>
            <div className="mt-1 flex flex-col gap-1">
              <div className="flex flex-wrap items-start gap-2">
                <Badge variant={selectedEmail.direction === 'outbound' ? 'default' : 'secondary'} className="text-xs">
                  {selectedEmail.direction === 'outbound' ? '↑ Sent' : '↓ Received'}
                </Badge>
                <span className="text-xs text-muted-foreground break-all min-w-0">
                  {selectedEmail.direction === 'outbound'
                    ? `To: ${selectedEmail.to_name ? `${selectedEmail.to_name} <${selectedEmail.to_address}>` : selectedEmail.to_address}`
                    : `From: ${selectedEmail.from_name ? `${selectedEmail.from_name} <${selectedEmail.from_address}>` : selectedEmail.from_address}`}
                </span>
              </div>
              <span className="text-xs text-muted-foreground">
                {format(new Date(selectedEmail.created_at), "MMM d, yyyy 'at' h:mm a")}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1 md:gap-2 shrink-0">
            {selectedEmail.lead_name && !isMobile && (
              <Link to={`/leads/${selectedEmail.lead_id}`}>
                <Badge variant="outline" className="cursor-pointer hover:bg-muted gap-1">
                  <User className="h-3 w-3" />
                  {selectedEmail.lead_name}
                  <ChevronRight className="h-3 w-3 opacity-50" />
                </Badge>
              </Link>
            )}
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => handleReply(selectedEmail)}>
              <Reply className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reply</span>
            </Button>
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => handleForward(selectedEmail)}>
              <Forward className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Forward</span>
            </Button>
            <Button aria-label="Delete email" size="sm" variant="ghost" className="gap-1.5 text-destructive hover:text-destructive" onClick={() => confirmDelete('single')}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {selectedEmail.direction === 'outbound' && (
          <div className="flex items-center gap-4 px-4 md:px-6 py-2 bg-muted/30 border-b text-xs text-muted-foreground flex-wrap">
            <span className={cn('flex items-center gap-1', selectedEmail.delivered_at && 'text-foreground')}>
              <CheckCircle2 className="h-3 w-3" /> Delivered {selectedEmail.delivered_at ? format(new Date(selectedEmail.delivered_at), 'MMM d, h:mm a') : '—'}
            </span>
            <span className={cn('flex items-center gap-1', selectedEmail.opened_at && 'text-primary')}>
              <Eye className="h-3 w-3" /> Opened {selectedEmail.opened_at ? format(new Date(selectedEmail.opened_at), 'MMM d, h:mm a') : '—'}
            </span>
            <span className={cn('flex items-center gap-1', selectedEmail.clicked_at && 'text-primary')}>
              <MousePointerClick className="h-3 w-3" /> Clicked {selectedEmail.clicked_at ? format(new Date(selectedEmail.clicked_at), 'MMM d, h:mm a') : '—'}
            </span>
            {selectedEmail.bounced_at && (
              <span className="flex items-center gap-1 text-destructive">
                <AlertTriangle className="h-3 w-3" /> Bounced {format(new Date(selectedEmail.bounced_at), 'MMM d, h:mm a')}
              </span>
            )}
          </div>
        )}

        <ScrollArea className="flex-1">
          <div className="px-4 md:px-6 py-4 md:py-6 w-full min-w-0 max-w-4xl">
            {selectedEmail.lead_name && isMobile && (
              <Link to={`/leads/${selectedEmail.lead_id}`} className="mb-3 inline-block">
                <Badge variant="outline" className="cursor-pointer hover:bg-muted gap-1">
                  <User className="h-3 w-3" />
                  {selectedEmail.lead_name}
                  <ChevronRight className="h-3 w-3 opacity-50" />
                </Badge>
              </Link>
            )}
            <div className="bg-card border rounded-xl p-0 md:p-0 min-h-[200px] max-w-full overflow-x-hidden">
              {selectedEmail.body_html ? (
                <ResponsiveEmailHtml
                  html={selectedEmail.body_html}
                  className="prose-sm dark:prose-invert"
                />
              ) : (
                <p className="text-sm whitespace-pre-wrap text-foreground">
                  {selectedEmail.body_text || '(No content)'}
                </p>
              )}
            </div>

            {renderAttachments(selectedEmail.attachments)}

            <div className="mt-4 flex gap-2">
              <button
                onClick={() => handleReply(selectedEmail)}
                className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground border rounded-lg px-4 py-3 flex-1 transition-colors hover:bg-muted/50"
              >
                <Reply className="h-4 w-4" />
                Reply
              </button>
              <button
                onClick={() => handleForward(selectedEmail)}
                className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground border rounded-lg px-4 py-3 flex-1 transition-colors hover:bg-muted/50"
              >
                <Forward className="h-4 w-4" />
                Forward
              </button>
            </div>
          </div>
        </ScrollArea>
      </div>
    );
  };

  return (
    <AppLayout pageTitle="Mailbox">
      <div className="flex h-[calc(100vh-4rem)] -m-4 md:-m-6 overflow-hidden">

        {/* ───── Left Sidebar (hidden on mobile) ───── */}
        {!isMobile && (
          <aside className="w-52 shrink-0 border-r bg-muted/20 flex flex-col py-4 px-3 gap-1">
            <Button onClick={handleCompose} className="w-full gap-2 mb-3 shadow-sm" size="sm">
              <Pencil className="h-4 w-4" />
              Compose
            </Button>

            <nav className="space-y-0.5">
              {folders.map((f) => (
                <button
                  key={f.id}
                  onClick={() => { setFolder(f.id); setSelectedEmail(null); clearSelection(); }}
                  className={cn(
                    'w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors',
                    folder === f.id
                      ? 'bg-primary text-primary-foreground font-medium'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    {f.icon}
                    {f.label}
                  </span>
                  {f.count != null && f.count > 0 && (
                    <span className={cn(
                      'text-[11px] font-semibold px-1.5 py-0.5 rounded-full min-w-[20px] text-center',
                      folder === f.id ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-primary text-primary-foreground'
                    )}>
                      {f.count}
                    </span>
                  )}
                </button>
              ))}
            </nav>

            <div className="mt-auto px-2">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <User className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{senderEmail || userEmail || 'No sender configured'}</span>
              </div>
            </div>
          </aside>
        )}

        {/* ───── Mobile: Folder tabs + compose ───── */}
        {isMobile && !showMobileDetail && (
          <div className="flex flex-col flex-1 min-w-0">
            {/* Mobile folder tabs */}
            <div className="flex items-center gap-1 px-2 py-2 border-b shrink-0 bg-muted/20">
              {folders.map((f) => (
                <button
                  key={f.id}
                  onClick={() => { setFolder(f.id); clearSelection(); }}
                  className={cn(
                    'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors',
                    folder === f.id
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-muted'
                  )}
                >
                  {f.icon}
                  {f.label}
                  {f.count != null && f.count > 0 && (
                    <span className={cn(
                      'text-[10px] font-bold px-1 rounded-full min-w-[16px] text-center',
                      folder === f.id ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-destructive text-destructive-foreground'
                    )}>
                      {f.count}
                    </span>
                  )}
                </button>
              ))}
              <div className="flex-1" />
              <Button onClick={handleCompose} size="sm" className="h-7 gap-1 text-xs">
                <Pencil className="h-3 w-3" />
                Compose
              </Button>
            </div>

            {/* Mobile toolbar */}
            <div className="flex items-center gap-1 px-3 py-2 border-b shrink-0 min-h-[40px]">
              <Checkbox
                checked={filteredEmails.length > 0 && selectedIds.size === filteredEmails.length}
                onCheckedChange={toggleSelectAll}
                className="me-1"
                aria-label="Select all"
              />
              {hasSelection ? (
                <>
                  <span className="text-xs text-muted-foreground me-1">{selectedIds.size}</span>
                  <Button aria-label="Mark selected as read" variant="ghost" size="icon" className="h-7 w-7" onClick={handleBulkMarkRead}><MailOpen className="h-3.5 w-3.5" /></Button>
                  <Button aria-label="Mark selected as unread" variant="ghost" size="icon" className="h-7 w-7" onClick={handleBulkMarkUnread}><MailCheck className="h-3.5 w-3.5" /></Button>
                  <Button aria-label="Delete selected" variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => confirmDelete('selected')}><Trash2 className="h-3.5 w-3.5" /></Button>
                  <div className="flex-1" />
                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={clearSelection}>Cancel</Button>
                </>
              ) : (
                <>
                  <div className="relative flex-1">
                    <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input placeholder="Search..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="ps-8 h-7 text-sm" />
                  </div>
                  <Button aria-label="Refresh" variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={fetchEmails}><RefreshCw className="h-3.5 w-3.5" /></Button>
                </>
              )}
            </div>

            {/* Mobile email list */}
            <ScrollArea className="flex-1">
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : filteredEmails.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center px-4">
                  <Inbox className="h-12 w-12 text-muted-foreground/20 mb-3" />
                  <p className="text-sm text-muted-foreground">
                    {searchQuery ? 'No emails match your search' : `No emails in ${folder}`}
                  </p>
                </div>
              ) : (
                <div className="divide-y overflow-x-hidden max-w-[100vw]">
                  {filteredEmails.map((email, index) => {
                    const isUnread = email.direction === 'inbound' && !email.read_at;
                    const isChecked = selectedIds.has(email.id);
                    const hasAttachments = email.attachments && email.attachments.length > 0;
                    const currentDateKey = getDateKey(email.created_at);
                    const prevDateKey = index > 0 ? getDateKey(filteredEmails[index - 1].created_at) : null;
                    const showDateSeparator = currentDateKey !== prevDateKey;
                    return (
                      <div key={email.id}>
                        {showDateSeparator && <DateSeparator label={formatDateSeparator(email.created_at)} />}
                        <div
                          className={cn(
                            'flex items-center gap-2 px-3 py-[10px] transition-colors overflow-hidden',
                            isUnread && !isChecked && 'bg-card',
                            !isUnread && !isChecked && 'bg-muted/30',
                            isChecked && 'bg-accent/50'
                          )}
                        >
                          <Checkbox checked={isChecked} onCheckedChange={() => toggleSelect(email.id)} className="shrink-0" onClick={(e) => e.stopPropagation()} />
                          <button onClick={() => markAsRead(email)} className="flex-1 min-w-0 text-start flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {hasAttachments && <Paperclip className="h-3 w-3 text-muted-foreground shrink-0" />}
                                <span className={cn('truncate block min-w-0', isUnread ? 'font-semibold text-foreground' : 'font-medium text-foreground')} style={{ fontSize: '0.9rem' }}>
                                  {email.direction === 'outbound' ? (email.to_name || email.to_address) : (email.from_name || email.from_address)}
                                </span>
                              </div>
                              <p className="whitespace-nowrap overflow-hidden text-ellipsis" style={{ fontSize: '0.85rem' }}>
                                <span className={isUnread ? 'text-foreground font-medium' : 'text-muted-foreground'}>{email.subject}</span>
                                <span className="text-muted-foreground/60"> — {email.body_text || '(No preview)'}</span>
                              </p>
                            </div>
                            <div className="shrink-0 w-[60px] text-end flex flex-col items-end gap-0.5">
                              {getStatusIcon(email)}
                              <span className="text-[10px] text-muted-foreground whitespace-nowrap">{formatEmailDate(email.created_at)}</span>
                            </div>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
          </div>
        )}

        {/* ───── Mobile detail view ───── */}
        {showMobileDetail && renderEmailDetail()}

        {/* ───── Desktop: Email List ───── */}
        {!isMobile && (
          <div className={cn(
            'flex flex-col border-r bg-background transition-all',
            selectedEmail ? 'w-72 shrink-0' : 'flex-1'
          )}>
            <div className="flex items-center gap-1 px-3 py-2 border-b shrink-0 min-h-[44px]">
              <Checkbox
                checked={filteredEmails.length > 0 && selectedIds.size === filteredEmails.length}
                onCheckedChange={toggleSelectAll}
                className="me-1"
                aria-label="Select all"
              />
              {hasSelection ? (
                <>
                  <span className="text-xs text-muted-foreground me-1">{selectedIds.size} selected</span>
                  <Button variant="ghost" size="icon" className="h-7 w-7" title="Mark as read" onClick={handleBulkMarkRead}><MailOpen className="h-3.5 w-3.5" /></Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" title="Mark as unread" onClick={handleBulkMarkUnread}><MailCheck className="h-3.5 w-3.5" /></Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" title="Delete" onClick={() => confirmDelete('selected')}><Trash2 className="h-3.5 w-3.5" /></Button>
                  <div className="flex-1" />
                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={clearSelection}>Cancel</Button>
                </>
              ) : (
                <>
                  <div className="relative flex-1">
                    <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input placeholder="Search..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="ps-8 h-7 text-sm" />
                  </div>
                  <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={fetchEmails} title="Refresh"><RefreshCw className="h-3.5 w-3.5" /></Button>
                </>
              )}
            </div>

            <ScrollArea className="flex-1">
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : filteredEmails.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center px-4">
                  <Inbox className="h-12 w-12 text-muted-foreground/20 mb-3" />
                  <p className="text-sm text-muted-foreground">
                    {searchQuery ? 'No emails match your search' : `No emails in ${folder}`}
                  </p>
                </div>
              ) : (
                <div className="divide-y">
                  {filteredEmails.map((email, index) => {
                    const isUnread = email.direction === 'inbound' && !email.read_at;
                    const isSelected = selectedEmail?.id === email.id;
                    const isChecked = selectedIds.has(email.id);
                    const hasAttachments = email.attachments && email.attachments.length > 0;
                    const currentDateKey = getDateKey(email.created_at);
                    const prevDateKey = index > 0 ? getDateKey(filteredEmails[index - 1].created_at) : null;
                    const showDateSeparator = currentDateKey !== prevDateKey;
                    return (
                      <div key={email.id}>
                        {showDateSeparator && <DateSeparator label={formatDateSeparator(email.created_at)} />}
                        <div
                          className={cn(
                            'flex items-center gap-2 px-3 py-[10px] transition-colors group',
                            isSelected ? 'bg-primary/10 border-s-2 border-primary' : '',
                            isUnread && !isSelected && !isChecked && 'bg-white dark:bg-card',
                            !isUnread && !isSelected && !isChecked && 'bg-muted/30 hover:bg-muted/50',
                            isChecked && 'bg-accent/50'
                          )}
                        >
                          <Checkbox checked={isChecked} onCheckedChange={() => toggleSelect(email.id)} className="shrink-0" onClick={(e) => e.stopPropagation()} />
                          <button onClick={() => markAsRead(email)} className="flex-1 min-w-0 text-start flex items-center justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {hasAttachments && <Paperclip className="h-3 w-3 text-muted-foreground shrink-0" />}
                                <span className={cn('truncate block min-w-0', isUnread ? 'font-semibold text-foreground' : 'font-medium text-foreground')} style={{ fontSize: '0.9rem' }}>
                                  {email.direction === 'outbound' ? (email.to_name || email.to_address) : (email.from_name || email.from_address)}
                                </span>
                                {email.lead_name && (
                                  <Badge variant="outline" className="text-[10px] py-0 px-1.5 h-4 font-normal shrink-0">{email.lead_name}</Badge>
                                )}
                              </div>
                              <p className="whitespace-nowrap overflow-hidden text-ellipsis" style={{ fontSize: '0.85rem' }}>
                                <span className={isUnread ? 'text-foreground font-medium' : 'text-muted-foreground'}>{email.subject}</span>
                                <span className="text-muted-foreground/60"> — {email.body_text || '(No preview)'}</span>
                              </p>
                            </div>
                            <div className="shrink-0 w-[60px] text-end flex flex-col items-end gap-0.5">
                              {getStatusIcon(email)}
                              <span className="text-[10px] text-muted-foreground whitespace-nowrap">{formatEmailDate(email.created_at)}</span>
                            </div>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
          </div>
        )}

        {/* ───── Desktop: Email Detail ───── */}
        {!isMobile && selectedEmail && renderEmailDetail()}

        {/* ───── Desktop: Empty state ───── */}
        {!isMobile && !selectedEmail && (
          <div className="flex-1 hidden md:flex flex-col items-center justify-center text-center text-muted-foreground bg-muted/10">
            <Mail className="h-16 w-16 mb-4 opacity-10" />
            <p className="text-sm font-medium">Select an email to read</p>
            <p className="text-xs mt-1">or</p>
            <Button onClick={handleCompose} variant="outline" size="sm" className="mt-3 gap-2">
              <Pencil className="h-4 w-4" />
              Compose new email
            </Button>
          </div>
        )}
      </div>

      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete email{deleteTarget === 'selected' && selectedIds.size > 1 ? 's' : ''}?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget === 'selected'
                ? `This will permanently delete ${selectedIds.size} selected email(s). This action cannot be undone.`
                : 'This will permanently delete this email. This action cannot be undone.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={executeDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <StandaloneComposeDialog
        open={composeOpen}
        onOpenChange={setComposeOpen}
        onSent={fetchEmails}
        replyTo={replyData || undefined}
        forwardBody={forwardData || undefined}
      />
    </AppLayout>
  );
}
