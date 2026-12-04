import { useState, useMemo, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRightLeft, Bot, Handshake, CalendarClock, Check, ChevronDown, Mail, MessageCircle, MoreHorizontal, Pencil, Phone, StickyNote, UserX } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { AppLayout } from '@/components/layout/AppLayout';
import { WhatsAppComposeDialog } from '@/components/leads/WhatsAppComposeDialog';
import { AddNoteDialog } from '@/components/leads/AddNoteDialog';
import { LogCallDialog, CallLogData } from '@/components/leads/LogCallDialog';
import { ScheduleCallbackDialog } from '@/components/leads/ScheduleCallbackDialog';
import { TransferLeadDialog } from '@/components/leads/TransferLeadDialog';
import { EditLeadDialog } from '@/components/leads/EditLeadDialog';
import { AIEngagementPanel } from '@/components/leads/AIEngagementPanel';
import { AIVoiceCallDialog } from '@/components/leads/AIVoiceCallDialog';
import { AICallStatusPanel } from '@/components/leads/AICallStatusPanel';
import { ComposeEmailDialog } from '@/components/leads/ComposeEmailDialog';
import { DealDialog } from '@/components/deals/DealDialog';
import { useDeals, type Deal } from '@/hooks/useCrmTables';
import { ConversationThread } from '@/components/conversation/ConversationThread';
import { LeadConversationPanel } from '@/components/conversation/LeadConversationPanel';
import { StatusPill } from '@/components/crm/StatusPill';
import { EmptyState, LoadingRows } from '@/components/crm/States';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useTeamDirectory } from '@/hooks/useTeamDirectory';
import { useLeadConversation } from '@/hooks/useLeadConversation';
import { useIsMobile } from '@/hooks/use-mobile';
import { useI18n } from '@/i18n';
import { LEAD_STATUSES } from '@/lib/status';
import { getInitials } from '@/lib/format';
import { LeadStatus, LeadTemperature, CallOutcome, Activity, PORTAL_SOURCE } from '@/types/crm';
import { cn } from '@/lib/utils';
import { useActivities } from '@/hooks/useActivities';
import { useCallbacks } from '@/hooks/useCallbacks';
import { useLead } from '@/hooks/useLeads';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { FunctionsHttpError } from '@supabase/supabase-js';

const LeadProfile = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, isAdmin, isManager } = useAuth();
  const [waOpen, setWaOpen] = useState(false);
  const [waRefresh, setWaRefresh] = useState(0);

  // Fetch lead from database
  const { lead, loading: leadLoading, updateLead } = useLead(id);
  // Source value of the property portal the lead came from (Property Finder, Bayut, Dubizzle).
  const portalSource = lead?.portal ? PORTAL_SOURCE[lead.portal] : undefined;
  
  const [highlightedActivities, setHighlightedActivities] = useState<string[]>([]);
  const [noteDialogOpen, setNoteDialogOpen] = useState(false);
  const [callDialogOpen, setCallDialogOpen] = useState(false);
  const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false);
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [aiCallDialogOpen, setAiCallDialogOpen] = useState(false);
  const [aiCallLoading, setAiCallLoading] = useState(false);
  const [aiCallStatusOpen, setAiCallStatusOpen] = useState(false);
  const [currentCallInteractionId, setCurrentCallInteractionId] = useState<string | null>(null);
  const [currentCallVoiceName, setCurrentCallVoiceName] = useState('AI Voice');
  const [pendingCallOutcome, setPendingCallOutcome] = useState<CallOutcome | undefined>();
  const [composeEmailOpen, setComposeEmailOpen] = useState(false);
  const [emailReplyTo, setEmailReplyTo] = useState<{ subject: string; messageId: string; threadId: string } | undefined>();
  const [emailForwardBody, setEmailForwardBody] = useState<{ subject: string; html: string; text: string; originalFrom: string; originalTo: string; originalDate: string } | undefined>();
  
  // User's voice settings and profile
  const [userVoice, setUserVoice] = useState<{ id: string; name: string } | null>(null);
  const [defaultVoiceId, setDefaultVoiceId] = useState<string | null>(null);
  const [agentFullName, setAgentFullName] = useState<string>('');
  
  // Fetch user's voice settings and name
  useEffect(() => {
    const fetchUserProfile = async () => {
      if (!user) return;
      
      const { data } = await supabase
        .from('profiles')
        .select('elevenlabs_voice_id, elevenlabs_voice_name, full_name')
        .eq('id', user.id)
        .maybeSingle();
      
      if (data) {
        setAgentFullName(data.full_name || '');
        if (data.elevenlabs_voice_id) {
          setUserVoice({
            id: data.elevenlabs_voice_id,
            name: data.elevenlabs_voice_name || 'My AI Voice',
          });
          setDefaultVoiceId(data.elevenlabs_voice_id);
        }
      }
    };
    
    fetchUserProfile();
  }, [user]);

  // Use database hooks for activities and callbacks
  const { 
    activities: dbActivities, 
    loading: activitiesLoading, 
    createActivity, 
    deleteActivity 
  } = useActivities(id);
  
  const { scheduleCallbackWithLead } = useCallbacks({ leadId: id });

  const { byId: teamById, nameOf } = useTeamDirectory();
  const { t, formatDate, formatRelative, formatAED } = useI18n();
  const isMobile = useIsMobile();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [dealOpen, setDealOpen] = useState(false);
  const [dealEditing, setDealEditing] = useState<Deal | null>(null);
  const leadDeals = useDeals(id);
  const conversation = useLeadConversation(id);

  // Transform DB activities to the format expected by LeadTimeline
  const activities: Activity[] = useMemo(() => {
    return dbActivities.map(a => ({
      id: a.id,
      created_at: a.created_at,
      lead_id: a.lead_id,
      type: a.type as Activity['type'],
      title: a.title,
      body: a.body || undefined,
      due_date: a.due_date || undefined,
      completed: a.completed,
      created_by: a.created_by || undefined,
      created_by_type: a.created_by_type as Activity['created_by_type'] || 'Human',
      metadata: a.metadata as Activity['metadata'],
      creator: (() => {
        const member = a.created_by ? teamById.get(a.created_by) : undefined;
        return member
          ? { id: member.id, full_name: member.full_name, email: member.email, role: 'agent' as const, is_active: true, ai_enabled_user: false, created_at: a.created_at }
          : undefined;
      })(),
    }));
  }, [dbActivities, teamById]);

  // Loading state
  if (leadLoading) {
    return (
      <AppLayout bleed>
        <div className="border-b bg-card px-6 py-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-11 w-11 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-6 w-56" />
              <Skeleton className="h-4 w-80" />
            </div>
          </div>
        </div>
        <LoadingRows rows={5} />
      </AppLayout>
    );
  }

  // Not found, or row-level security hides it from this user
  if (!lead) {
    return (
      <AppLayout>
        <EmptyState
          icon={UserX}
          title={t('profile.notFoundTitle')}
          body={t('profile.notFoundBody')}
          action={
            <Button variant="secondary" onClick={() => navigate('/leads')}>
              <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
              {t('profile.back')}
            </Button>
          }
          className="mt-16"
        />
      </AppLayout>
    );
  }

  const handleStatusChange = async (status: LeadStatus) => {
    const previousStatus = lead.status;
    await updateLead({ status });
    
    await createActivity({
      lead_id: lead.id,
      type: 'status_change',
      title: `Status changed to ${status}`,
      body: `Lead moved from ${previousStatus} to ${status}`,
      completed: true,
      created_by_type: 'Human',
    });
    
    toast.success(`Lead status updated to ${status}`);
  };

  const handleTemperatureChange = async (temperature: LeadTemperature) => {
    await updateLead({ temperature });
    
    await createActivity({
      lead_id: lead.id,
      type: 'note',
      title: `Lead marked as ${temperature}`,
      completed: true,
      created_by_type: 'Human',
    });
    
    toast.success(`Lead temperature set to ${temperature}`);
  };

  const handleCallOutcome = (outcome: CallOutcome) => {
    setPendingCallOutcome(outcome);
    setCallDialogOpen(true);
  };

  const handleSaveCallLog = async (data: CallLogData) => {
    await createActivity({
      lead_id: lead.id,
      type: 'call',
      title: `Call: ${data.outcome}`,
      body: data.notes || undefined,
      completed: true,
      created_by_type: 'Human',
      metadata: {
        outcome: data.outcome,
        duration: data.duration || null,
        temperature: data.temperature || null,
        nextContactDate: data.nextContactDate?.toISOString() || null,
      },
    });
    
    // Update lead status and temperature if provided
    if (data.outcome === 'Answered') {
      await updateLead({
        status: data.status || (lead.status === 'New' ? 'Contacted' : lead.status),
        temperature: data.temperature || lead.temperature,
        answered_at: new Date().toISOString(),
        answered_by: user?.id,
        ai_state: 'HumanTookOver',
      });
    }

    // If next contact date is scheduled, add a callback and task activity
    if (data.nextContactDate) {
      const timeLabel = data.nextContactTime || format(data.nextContactDate, 'HH:mm');
      await scheduleCallbackWithLead({
        lead_id: lead.id,
        callback_time: data.nextContactDate.toISOString(),
        notes: `Follow-up scheduled after call${data.nextContactTime ? ` at ${data.nextContactTime}` : ''}`,
      });
      
      await createActivity({
        lead_id: lead.id,
        type: 'task',
        title: 'Scheduled Callback',
        body: `Follow-up scheduled for ${format(data.nextContactDate, 'EEEE, MMMM d, yyyy')} at ${timeLabel}`,
        due_date: data.nextContactDate.toISOString(),
        completed: false,
        created_by_type: 'Human',
        metadata: {
          scheduled_time: `${format(data.nextContactDate, 'MMM d')} at ${timeLabel}`,
        },
      });
    }

    // If meeting is scheduled, invoke the schedule-meeting edge function
    if (data.meeting) {
      try {
        // Get agent name from profile
        const { data: profile } = await supabase
          .from('profiles')
          .select('full_name')
          .eq('id', user!.id)
          .maybeSingle();

        const agentName = profile?.full_name || 'Your Agent';

        const { data: meetingResult, error: meetingError } = await supabase.functions.invoke('schedule-meeting', {
          body: {
            leadId: lead.id,
            agentName,
            meetingDate: data.meeting.meetingDate.toISOString(),
            // The exact start instant in the user's own time zone; the server prefers this.
            meetingAt: (() => {
              const [h, m] = data.meeting.meetingTime.split(':').map(Number);
              const at = new Date(data.meeting.meetingDate);
              at.setHours(h, m, 0, 0);
              return at.toISOString();
            })(),
            meetingTime: data.meeting.meetingTime,
            withReminder: data.meeting.withReminder,
            message: data.meeting.message || `Your meeting with ${agentName} has been successfully scheduled for ${format(data.meeting.meetingDate, 'EEEE, MMMM d, yyyy')} at ${data.meeting.meetingTime}.`,
            zoomLink: data.meeting.zoomLink,
          },
        });

        if (meetingError) {
          console.error('Error scheduling meeting:', meetingError);
          toast.error('Call logged but meeting scheduling failed');
        } else {
          // Also create a calendar event so it shows on the calendar
          const meetingDateStr = format(data.meeting.meetingDate, 'yyyy-MM-dd');
          await supabase.from('calendar_events').insert({
            created_by: user!.id,
            title: `Meeting with ${lead.full_name}`,
            event_date: meetingDateStr,
            event_time: data.meeting.meetingTime + ':00',
            end_time: null,
            repeat_type: 'never',
            notes: data.meeting.message || null,
            url: data.meeting.zoomLink || null,
            lead_id: lead.id,
          });
          toast.success(`Meeting scheduled${data.meeting.withReminder ? ' with reminders' : ''}`);
        }
      } catch (err) {
        console.error('Meeting scheduling error:', err);
        toast.error('Call logged but meeting scheduling failed');
      }
    }
    
    toast.success('Call logged successfully');
  };

  const handleScheduleCallback = async (date: Date, time: string, notes?: string) => {
    // Save to callbacks table
    await scheduleCallbackWithLead({
      lead_id: lead.id,
      callback_time: date.toISOString(),
      notes: notes || `Follow-up call scheduled at ${time}`,
    });
    
    // Also create an activity for the timeline
    await createActivity({
      lead_id: lead.id,
      type: 'task',
      title: 'Callback Scheduled',
      body: notes || `Follow-up call scheduled for ${format(date, 'EEEE, MMMM d')} at ${time}`,
      due_date: date.toISOString(),
      completed: false,
      created_by_type: 'Human',
      metadata: {
        scheduled_time: `${format(date, 'MMM d')} at ${time}`,
      },
    });
    
    toast.success(`Callback scheduled for ${format(date, 'MMM d')} at ${time}`);
    setScheduleDialogOpen(false);
  };

  const handleTransferLead = async (targetUserId: string, targetUserName: string, notes?: string) => {
    const previousUser = lead.assigned_user;
    
    // Update the lead assignment in the database
    await updateLead({
      assigned_to: targetUserId,
    });
    
    // Log the transfer activity
    await createActivity({
      lead_id: lead.id,
      type: 'system',
      title: 'Lead Transferred',
      body: notes 
        ? `Lead transferred from ${previousUser?.full_name || 'Unassigned'} to ${targetUserName}. Reason: ${notes}`
        : `Lead transferred from ${previousUser?.full_name || 'Unassigned'} to ${targetUserName}`,
      completed: true,
      created_by_type: 'Human',
    });
    
    toast.success(`Lead transferred to ${targetUserName}`);
  };

  const handleDeleteActivity = async (activityId: string) => {
    await deleteActivity(activityId);
    setHighlightedActivities((prev) => prev.filter(id => id !== activityId));
  };

  const handleHighlightActivity = (activityId: string) => {
    setHighlightedActivities((prev) => 
      prev.includes(activityId) 
        ? prev.filter(id => id !== activityId)
        : [...prev, activityId]
    );
  };

  const handleCall = () => {
    window.open(`tel:${lead.phone}`, '_self');
    setCallDialogOpen(true);
  };

  const handleWhatsApp = () => {
    setWaOpen(true);
  };

  const handleEmail = () => {
    if (lead.email) {
      setEmailReplyTo(undefined);
      setComposeEmailOpen(true);
    } else {
      toast.error('This lead has no email address');
    }
  };

  const handleEmailReply = (email: any) => {
    setEmailForwardBody(undefined);
    setEmailReplyTo({
      subject: email.subject,
      messageId: email.resend_message_id || '',
      threadId: email.thread_id || '',
    });
    setComposeEmailOpen(true);
  };

  const handleEmailForward = (email: any) => {
    setEmailReplyTo(undefined);
    setEmailForwardBody({
      subject: email.subject,
      html: email.body_html || '',
      text: email.body_text || '',
      originalFrom: email.from_name ? `${email.from_name} <${email.from_address}>` : email.from_address,
      originalTo: email.to_name ? `${email.to_name} <${email.to_address}>` : email.to_address,
      originalDate: new Date(email.created_at).toLocaleString(),
    });
    setComposeEmailOpen(true);
  };

  const handleSendBrochure = () => {
    toast.info('Brochure panel opening soon...');
  };

  const handleAddNote = async (note: string) => {
    await createActivity({
      lead_id: lead.id,
      type: 'note',
      title: 'Note added',
      body: note,
      completed: true,
      created_by_type: 'Human',
    });
    toast.success('Note added successfully');
  };

  const handleTakeOver = async () => {
    await updateLead({
      ai_state: 'HumanTookOver',
      answered_at: new Date().toISOString(),
      answered_by: user?.id,
    });
    
    await createActivity({
      lead_id: lead.id,
      type: 'system',
      title: 'Human took over from AI',
      body: 'Agent took control of this lead from AI assistant',
      completed: true,
      created_by_type: 'Human',
    });
    
    toast.success('You are now handling this lead');
  };

  const handleAICall = () => {
    setAiCallDialogOpen(true);
  };

  const handleStartAICall = async (voiceId: string, voiceName: string) => {
    setAiCallLoading(true);
    try {
      // Call the Twilio AI Call edge function
      const { data, error } = await supabase.functions.invoke('twilio-ai-call', {
        body: { 
          leadId: lead.id, 
          to: lead.phone,
        },
      });

      if (error) {
        // twilio-ai-call answers 409 { error, code } when the calling policy
        // stops the call (outside hours, blocked date, daily or weekly cap).
        let message = error.message || 'Failed to start AI call';
        if (error instanceof FunctionsHttpError) {
          const body = await error.context.json().catch(() => null);
          if (typeof body?.error === 'string') message = body.error;
        }
        throw new Error(message);
      }

      if (!data.success) {
        throw new Error(data.error || 'Failed to initiate call');
      }

      // Store the interaction ID and open the status panel
      setCurrentCallInteractionId(data.interactionId || null);
      setCurrentCallVoiceName(voiceName);
      setAiCallDialogOpen(false);
      setAiCallStatusOpen(true);
      
      toast.success(`AI calling ${lead.full_name}...`);
    } catch (error) {
      console.error('Error starting AI call:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to start AI call');
    } finally {
      setAiCallLoading(false);
    }
  };

  const handleCallComplete = async (notes: string, status: string) => {
    // Log the completed call to timeline
    await createActivity({
      lead_id: lead.id,
      type: 'call',
      title: `AI Call ${status === 'completed' ? 'Completed' : status === 'no_answer' ? 'No Answer' : 'Ended'}`,
      body: notes || `AI call ended with status: ${status}`,
      completed: true,
      created_by_type: 'AI',
      metadata: {
        call_type: 'ai_outbound',
        voice_name: currentCallVoiceName,
        call_status: status,
        interaction_id: currentCallInteractionId,
      },
    });

    // Reset call state
    setCurrentCallInteractionId(null);
  };

  const openTasks = activities
    .filter((a) => a.type === 'task' && !a.completed && a.due_date)
    .sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? ''));
  const nextDue = [lead.next_contact_date, openTasks[0]?.due_date].filter(Boolean).sort()[0] as string | undefined;
  const nextTitle = openTasks[0] && openTasks[0].due_date === nextDue ? openTasks[0].title : t('profile.callbackFor', undefined, { when: '' }).trim();
  const nextOverdue = !!nextDue && new Date(nextDue) < new Date();
  const ownerName = lead.assigned_to ? (lead.assigned_to === user?.id ? t('common.you') : nameOf(lead.assigned_to)) : t('common.unassigned');
  const canWhatsApp = isAdmin || isManager || lead.assigned_to === user?.id;
  const when = (iso: string) => formatDate(iso, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
  const logOutcome = () => {
    setPendingCallOutcome(undefined);
    setCallDialogOpen(true);
  };

  const field = (label: string, value: React.ReactNode) => (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{value || <span className="text-muted-foreground">{t('profile.notSet')}</span>}</dd>
    </>
  );

  const details = (
    <div className="divide-y">
      <section className="p-5" aria-labelledby="req-h">
        <div className="mb-2.5 flex items-center">
          <h2 id="req-h" className="text-sm font-semibold">{t('profile.requirements')}</h2>
          <Button variant="ghost" size="sm" className="ms-auto" onClick={() => setEditDialogOpen(true)}>
            {t('profile.edit')}
          </Button>
        </div>
        <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
          {field(t('profile.lookingFor'), lead.purpose ? t(`profile.purpose.${lead.purpose}`, lead.purpose) : undefined)}
          {field(
            t('profile.budget'),
            lead.budget_min || lead.budget_max ? (
              <span className="num">
                {lead.budget_min ? formatAED(lead.budget_min) : ''}
                {lead.budget_min && lead.budget_max ? ' – ' : ''}
                {lead.budget_max ? formatAED(lead.budget_max) : ''}
              </span>
            ) : undefined,
          )}
          {field(t('profile.areas'), lead.preferred_area)}
          {field(t('profile.unit'), lead.preferred_unit_type)}
        </dl>
      </section>
      <section className="p-5" aria-labelledby="contact-h">
        <h2 id="contact-h" className="mb-2.5 text-sm font-semibold">{t('profile.contact')}</h2>
        <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
          {field(t('profile.mobile'), <bdi dir="ltr" className="num">{lead.phone}</bdi>)}
          {field(t('common.email'), lead.email)}
          {field(t('profile.nationality'), lead.nationality)}
          {field(t('profile.language'), lead.language)}
        </dl>
      </section>
      <section className="p-5" aria-labelledby="consent-h">
        <h2 id="consent-h" className="mb-2.5 text-sm font-semibold">{t('profile.consent')}</h2>
        <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
          {field(t('profile.waOptIn'), lead.whatsapp_opt_in ? t('profile.yes') : t('profile.no'))}
          {field(t('profile.doNotContact'), <span className={cn(lead.do_not_contact && 'font-medium text-destructive')}>{lead.do_not_contact ? t('profile.yes') : t('profile.no')}</span>)}
          {field(t('profile.doNotCall'), lead.do_not_call ? t('profile.yes') : t('profile.no'))}
        </dl>
      </section>
      <section className="p-5" aria-labelledby="tasks-h">
        <div className="mb-2.5 flex items-center">
          <h2 id="tasks-h" className="text-sm font-semibold">{t('profile.tasks')}</h2>
          <Button variant="ghost" size="sm" className="ms-auto" onClick={() => setScheduleDialogOpen(true)}>
            {t('profile.schedule')}
          </Button>
        </div>
        {openTasks.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('profile.noTasks')}</p>
        ) : (
          <ul className="space-y-2">
            {openTasks.slice(0, 5).map((task) => (
              <li key={task.id} className="rounded-lg bg-secondary px-3 py-2 text-sm">
                <p className="font-medium">{task.title}</p>
                {task.due_date && (
                  <p className={cn('num text-xs', new Date(task.due_date) < new Date() ? 'text-destructive' : 'text-muted-foreground')}>{when(task.due_date)}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="p-5" aria-labelledby="deals-h">
        <div className="mb-2.5 flex items-center">
          <h2 id="deals-h" className="text-sm font-semibold">{t('deals.forLead')}</h2>
          <Button variant="ghost" size="sm" className="ms-auto" onClick={() => setDealOpen(true)}>
            {t('deals.createForLead')}
          </Button>
        </div>
        {(leadDeals.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('deals.noneForLead')}</p>
        ) : (
          <ul className="space-y-2">
            {leadDeals.data!.map((d) => (
              <li key={d.id}>
                <button type="button" onClick={() => setDealEditing(d)} className="w-full rounded-lg bg-secondary px-3 py-2 text-start text-sm hover:bg-accent">
                  <span className="block font-medium">{d.title}</span>
                  <span className="num text-xs text-muted-foreground">
                    {t(`deals.stage.${d.stage}`)} · {formatAED(d.value_aed)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="p-5" aria-label={t('profile.ai')}>
        <AIEngagementPanel lead={lead} />
      </section>
    </div>
  );

  const nextStrip = (
    <div
      role="status"
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm sm:px-6',
        !nextDue || nextOverdue ? 'bg-warning-bg text-warning' : 'bg-card text-foreground',
      )}
    >
      <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />
      {nextDue ? (
        <span>
          <b>{t('profile.next')}</b> {nextTitle} · <span className="num">{when(nextDue)}</span>
        </span>
      ) : (
        <b>{t('profile.noNext')}</b>
      )}
      <Button variant="ghost" size="sm" className="ms-auto text-inherit" onClick={() => setScheduleDialogOpen(true)}>
        {nextDue ? t('profile.change') : t('profile.setNext')}
      </Button>
    </div>
  );

  const statusMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="inline-flex items-center gap-1 rounded-full" aria-label={t('profile.changeStatus')}>
          <StatusPill status={lead.status} doNotContact={lead.do_not_contact} />
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {LEAD_STATUSES.map((s) => (
          <DropdownMenuItem key={s} onClick={() => void handleStatusChange(s as LeadStatus)}>
            <StatusPill status={s} />
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const moreMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" size="icon" aria-label={t('profile.more')}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onClick={handleEmail} disabled={!lead.email}>
          <Mail className="me-2 h-4 w-4" aria-hidden="true" />
          {t('profile.email')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setScheduleDialogOpen(true)}>
          <CalendarClock className="me-2 h-4 w-4" aria-hidden="true" />
          {t('profile.schedule')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setNoteDialogOpen(true)}>
          <StickyNote className="me-2 h-4 w-4" aria-hidden="true" />
          {t('profile.addNote')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setDealOpen(true)}>
          <Handshake className="me-2 h-4 w-4" aria-hidden="true" />
          {t('profile.createDeal')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTransferDialogOpen(true)}>
          <ArrowRightLeft className="me-2 h-4 w-4" aria-hidden="true" />
          {t('profile.transfer')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleAICall}>
          <Bot className="me-2 h-4 w-4" aria-hidden="true" />
          {t('profile.aiCall')}
        </DropdownMenuItem>
        {lead.ai_state === 'AIEngaging' && (
          <DropdownMenuItem onClick={() => void handleTakeOver()}>
            <Bot className="me-2 h-4 w-4" aria-hidden="true" />
            {t('profile.takeOver')}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => setEditDialogOpen(true)}>
          <Pencil className="me-2 h-4 w-4" aria-hidden="true" />
          {t('profile.edit')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const header = (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b bg-card px-4 py-3.5 sm:px-6">
      <Button variant="ghost" size="icon" onClick={() => navigate('/leads')} aria-label={t('profile.back')}>
        <ArrowLeft className="h-5 w-5 rtl:-scale-x-100" />
      </Button>
      <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#DDEBE3] text-[15px] font-semibold text-[#14532D] sm:flex" aria-hidden="true">
        {getInitials(lead.full_name)}
      </span>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-xl font-semibold sm:text-2xl">{lead.full_name}</h1>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-text-2 sm:text-sm">
          {statusMenu}
          <button
            type="button"
            onClick={() => setTransferDialogOpen(true)}
            className="inline-flex items-center gap-1 rounded-md px-1 hover:bg-secondary"
            aria-label={`${t('profile.changeOwner')}: ${ownerName}`}
          >
            {ownerName}
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <bdi dir="ltr" className="num">{lead.phone}</bdi>
          {lead.language && <span className="rounded bg-secondary px-1.5 text-xs font-medium">{lead.language}</span>}
          <span>{t(`source.${lead.source}`, lead.source)} · {formatRelative(lead.created_at)}</span>
          {portalSource && portalSource !== lead.source && (
            <span className="rounded bg-secondary px-1.5 text-xs font-medium">{t(`source.${portalSource}`, portalSource)}</span>
          )}
          {portalSource === lead.source && lead.source_campaign && (
            <bdi className="text-xs">{t('profile.listingRef', undefined, { ref: lead.source_campaign })}</bdi>
          )}
          {lead.last_activity_at && <span>{t('profile.lastContact', undefined, { when: formatRelative(lead.last_activity_at) })}</span>}
        </div>
      </div>
      {!isMobile && (
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={handleCall}>
            <Phone className="h-4 w-4" aria-hidden="true" />
            {t('common.call')}
          </Button>
          <Button variant="secondary" onClick={handleWhatsApp} disabled={!canWhatsApp || lead.do_not_contact}>
            <MessageCircle className="h-4 w-4 text-whatsapp" aria-hidden="true" />
            {t('common.whatsapp')}
          </Button>
          <Button variant="primary" onClick={logOutcome}>
            <Check className="h-4 w-4" aria-hidden="true" />
            {t('profile.logOutcome')}
          </Button>
          {moreMenu}
        </div>
      )}
      {isMobile && moreMenu}
    </header>
  );

  return (
    <AppLayout pageTitle={lead.full_name} bleed>
      {isMobile ? (
        <div className="flex min-h-[calc(100dvh-56px)] flex-col pb-[148px]">
          {header}
          {nextStrip}
          <div className="flex justify-end px-4 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setDetailsOpen(true)}>
              {t('profile.details')}
            </Button>
          </div>
          <ConversationThread
            items={conversation.data}
            isLoading={conversation.isLoading}
            error={conversation.error}
            onRetry={() => void conversation.refetch()}
            showFilters={false}
          />
          <div
            role="toolbar"
            aria-label={t('profile.more')}
            className="fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-30 grid grid-cols-4 gap-2 border-t bg-card px-3 py-2.5"
          >
            {[
              { label: t('common.call'), icon: Phone, onClick: handleCall },
              { label: t('common.whatsapp'), icon: MessageCircle, onClick: handleWhatsApp, disabled: !canWhatsApp || lead.do_not_contact },
              { label: t('common.note'), icon: StickyNote, onClick: () => setNoteDialogOpen(true) },
              { label: t('common.schedule'), icon: CalendarClock, onClick: () => setScheduleDialogOpen(true) },
            ].map((a) => (
              <Button key={a.label} variant="secondary" disabled={a.disabled} onClick={a.onClick} className="h-[52px] flex-col gap-0.5 rounded-xl text-xs">
                <a.icon className={cn('!h-5 !w-5', a.icon === MessageCircle && 'text-whatsapp')} aria-hidden="true" />
                {a.label}
              </Button>
            ))}
          </div>
          <Sheet open={detailsOpen} onOpenChange={setDetailsOpen}>
            <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-2xl p-0">
              <SheetHeader className="px-5 pt-5 text-start">
                <SheetTitle>{t('profile.details')}</SheetTitle>
              </SheetHeader>
              {details}
            </SheetContent>
          </Sheet>
        </div>
      ) : (
        <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_340px] grid-rows-[auto_auto_minmax(0,1fr)]">
          <div className="col-span-2">{header}</div>
          <div className="col-span-2 border-b">{nextStrip}</div>
          <LeadConversationPanel lead={lead} className="min-h-0" />
          <aside aria-label={t('profile.details')} className="min-h-0 overflow-y-auto border-s bg-card">
            {details}
          </aside>
        </div>
      )}

      {/* Dialogs */}
      <AddNoteDialog open={noteDialogOpen} onOpenChange={setNoteDialogOpen} onSave={handleAddNote} leadName={lead.full_name} />
      <LogCallDialog
        open={callDialogOpen}
        onOpenChange={setCallDialogOpen}
        onSave={handleSaveCallLog}
        leadName={lead.full_name}
        agentName={agentFullName}
        initialOutcome={pendingCallOutcome}
      />
      <ScheduleCallbackDialog open={scheduleDialogOpen} onOpenChange={setScheduleDialogOpen} onSave={handleScheduleCallback} leadName={lead.full_name} />
      <TransferLeadDialog open={transferDialogOpen} onOpenChange={setTransferDialogOpen} lead={lead} onTransfer={handleTransferLead} />
      <EditLeadDialog
        lead={lead}
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}
        onSave={async (updates) => {
          await updateLead(updates);
        }}
      />
      <AIVoiceCallDialog
        open={aiCallDialogOpen}
        onOpenChange={setAiCallDialogOpen}
        lead={lead}
        userVoice={userVoice}
        defaultVoiceId={defaultVoiceId}
        onStartCall={handleStartAICall}
        isLoading={aiCallLoading}
      />
      <AICallStatusPanel
        open={aiCallStatusOpen}
        onOpenChange={setAiCallStatusOpen}
        lead={lead}
        interactionId={currentCallInteractionId}
        voiceName={currentCallVoiceName}
        onCallComplete={handleCallComplete}
      />
      <ComposeEmailDialog open={composeEmailOpen} onOpenChange={setComposeEmailOpen} lead={lead} replyTo={emailReplyTo} forwardBody={emailForwardBody} />
      <DealDialog open={dealOpen} onOpenChange={setDealOpen} lead={lead} />
      <DealDialog open={!!dealEditing} onOpenChange={(o) => !o && setDealEditing(null)} deal={dealEditing} />
      <WhatsAppComposeDialog open={waOpen} onOpenChange={setWaOpen} lead={lead} onSent={() => void conversation.refetch()} />
    </AppLayout>
  );
};

export default LeadProfile;
