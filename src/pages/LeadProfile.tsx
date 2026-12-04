import { useState, useMemo, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { LeadDetailsCard } from '@/components/leads/LeadDetailsCard';
import { LeadStatusSelector } from '@/components/leads/LeadStatusSelector';
import { LeadTimeline } from '@/components/leads/LeadTimeline';
import { QuickActionsBar } from '@/components/leads/QuickActionsBar';
import { WhatsAppComposeDialog } from '@/components/leads/WhatsAppComposeDialog';
import { WhatsAppConversation } from '@/components/leads/WhatsAppConversation';
import { AddNoteDialog } from '@/components/leads/AddNoteDialog';
import { LogCallDialog, CallLogData } from '@/components/leads/LogCallDialog';
import { ScheduleCallbackDialog } from '@/components/leads/ScheduleCallbackDialog';
import { TransferLeadDialog } from '@/components/leads/TransferLeadDialog';
import { EditLeadDialog } from '@/components/leads/EditLeadDialog';
import { AIEngagementPanel } from '@/components/leads/AIEngagementPanel';
import { AIVoiceCallDialog } from '@/components/leads/AIVoiceCallDialog';
import { AICallStatusPanel } from '@/components/leads/AICallStatusPanel';
import { ComposeEmailDialog } from '@/components/leads/ComposeEmailDialog';
import { LeadEmailInbox } from '@/components/leads/LeadEmailInbox';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { useTeamDirectory } from '@/hooks/useTeamDirectory';
import { LeadStatus, LeadTemperature, CallOutcome, Activity, Lead } from '@/types/crm';
import { ArrowLeft, Activity as ActivityIcon, Clock, Bot, ArrowRightLeft, CalendarClock, Loader2, Mail, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { useActivities } from '@/hooks/useActivities';
import { useCallbacks } from '@/hooks/useCallbacks';
import { useLead } from '@/hooks/useLeads';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';

const LeadProfile = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, isAdmin, isManager } = useAuth();
  const [waOpen, setWaOpen] = useState(false);
  const [waRefresh, setWaRefresh] = useState(0);

  // Fetch lead from database
  const { lead, loading: leadLoading, updateLead } = useLead(id);
  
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

  const { byId: teamById } = useTeamDirectory();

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
      <AppLayout>
        <div className="flex flex-col items-center justify-center h-[60vh] text-center">
          <Loader2 className="h-12 w-12 animate-spin text-primary mb-4" />
          <p className="text-muted-foreground">Loading lead details...</p>
        </div>
      </AppLayout>
    );
  }

  // Not found state
  if (!lead) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center h-[60vh] text-center">
          <ActivityIcon className="h-16 w-16 text-muted-foreground/30 mb-4" />
          <h2 className="text-xl font-semibold">Lead not found</h2>
          <p className="text-muted-foreground mt-1">
            The lead you're looking for doesn't exist or has been deleted.
          </p>
          <Button variant="outline" className="mt-4" onClick={() => navigate('/leads')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Leads
          </Button>
        </div>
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

      if (error) throw error;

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

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{lead.full_name}</h1>
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {lead.source}
                </span>
                {lead.ai_state !== 'Idle' && lead.ai_state !== 'Disabled' && (
                  <span className={cn(
                    'flex items-center gap-1 px-2 py-0.5 rounded-full text-xs',
                    lead.ai_state === 'AIEngaging' && 'bg-accent/10 text-accent',
                    lead.ai_state === 'TimerRunning' && 'bg-info/10 text-info',
                    lead.ai_state === 'HumanTookOver' && 'bg-success/10 text-success',
                  )}>
                    <Bot className="h-3 w-3" />
                    {lead.ai_state}
                  </span>
                )}
              </div>
            </div>
          </div>
          
          {/* Header Actions */}
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setScheduleDialogOpen(true)}>
              <CalendarClock className="h-4 w-4 mr-2" />
              Schedule Callback
            </Button>
            <Button variant="outline" size="sm" onClick={() => setTransferDialogOpen(true)}>
              <ArrowRightLeft className="h-4 w-4 mr-2" />
              Transfer
            </Button>
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column - Details & AI */}
          <div className="lg:col-span-3 space-y-6">
            <div className="bg-card rounded-xl border p-4">
              <LeadDetailsCard lead={lead} onEdit={() => setEditDialogOpen(true)} />
            </div>
            
            {/* AI Engagement Panel */}
            <AIEngagementPanel lead={lead} onRefresh={() => {}} />
          </div>

          {/* Center Column - Actions & Status */}
          <div className="lg:col-span-4 space-y-6">
            <div className="bg-card rounded-xl border p-4">
              <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-4">
                Quick Actions
              </h3>
              <QuickActionsBar
                lead={lead}
                onCall={handleCall}
                onAICall={handleAICall}
                onWhatsApp={handleWhatsApp}
                canWhatsApp={isAdmin || isManager || lead.assigned_to === user?.id}
                onEmail={handleEmail}
                onSendBrochure={handleSendBrochure}
                onAddNote={() => setNoteDialogOpen(true)}
                onScheduleMeeting={() => setScheduleDialogOpen(true)}
                onAddTask={() => toast.info('Add task coming soon...')}
                onUploadFile={() => toast.info('File upload coming soon...')}
                onCreateDeal={() => toast.info('Create deal coming soon...')}
                onTakeOver={handleTakeOver}
              />
            </div>

            <div className="bg-card rounded-xl border p-4">
              <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider mb-4">
                Lead Status & Qualification
              </h3>
              <LeadStatusSelector
                currentStatus={lead.status}
                currentTemperature={lead.temperature}
                onStatusChange={handleStatusChange}
                onTemperatureChange={handleTemperatureChange}
                onCallOutcome={handleCallOutcome}
              />
            </div>
          </div>

          {/* Right Column - Timeline */}
          <div className="lg:col-span-5">
            <div className="bg-card rounded-xl border">
              <Tabs defaultValue="timeline" className="w-full">
                <div className="px-4 pt-4 border-b">
                  <TabsList className="grid w-full grid-cols-4">
                    <TabsTrigger value="timeline" className="gap-2">
                      <ActivityIcon className="h-4 w-4" />
                      Timeline
                    </TabsTrigger>
                    <TabsTrigger value="emails" className="gap-2">
                      <Mail className="h-4 w-4" />
                      Emails
                    </TabsTrigger>
                    <TabsTrigger value="whatsapp" className="gap-2">
                      <MessageCircle className="h-4 w-4" />
                      WhatsApp
                    </TabsTrigger>
                    <TabsTrigger value="tasks" className="gap-2">
                      <Clock className="h-4 w-4" />
                      Tasks
                    </TabsTrigger>
                  </TabsList>
                </div>
                <TabsContent value="timeline" className="m-0">
                  <ScrollArea className="h-[600px]">
                    <div className="p-4">
                      {activitiesLoading ? (
                        <div className="space-y-4">
                          {[1, 2, 3].map(i => (
                            <div key={i} className="flex gap-3">
                              <Skeleton className="h-8 w-8 rounded-full" />
                              <div className="flex-1 space-y-2">
                                <Skeleton className="h-4 w-3/4" />
                                <Skeleton className="h-3 w-1/2" />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <LeadTimeline 
                          activities={activities} 
                          onDeleteActivity={handleDeleteActivity}
                          onHighlightActivity={handleHighlightActivity}
                          highlightedActivities={highlightedActivities}
                        />
                      )}
                    </div>
                  </ScrollArea>
                </TabsContent>
                <TabsContent value="whatsapp" className="m-0">
                  <ScrollArea className="h-[600px]">
                    <div className="p-4"><WhatsAppConversation leadId={lead.id} refreshKey={waRefresh} /></div>
                  </ScrollArea>
                </TabsContent>
                <TabsContent value="emails" className="m-0">
                  <LeadEmailInbox
                    lead={lead}
                    onCompose={() => { setEmailReplyTo(undefined); setEmailForwardBody(undefined); setComposeEmailOpen(true); }}
                    onReply={handleEmailReply}
                    onForward={handleEmailForward}
                  />
                </TabsContent>
                <TabsContent value="tasks" className="m-0 p-4">
                  <div className="space-y-3">
                    {activities.filter(a => a.type === 'task' && !a.completed).length > 0 ? (
                      activities
                        .filter(a => a.type === 'task' && !a.completed)
                        .map(task => (
                          <div key={task.id} className="p-3 rounded-lg bg-muted/50 border">
                            <div className="flex items-center gap-2">
                              <CalendarClock className="h-4 w-4 text-primary" />
                              <span className="font-medium text-sm">{task.title}</span>
                            </div>
                            {task.body && (
                              <p className="text-sm text-muted-foreground mt-1">{task.body}</p>
                            )}
                            {task.metadata?.scheduled_time && (
                              <p className="text-xs text-primary mt-2">
                                {String(task.metadata.scheduled_time)}
                              </p>
                            )}
                          </div>
                        ))
                    ) : (
                      <div className="flex flex-col items-center justify-center py-12 text-center">
                        <Clock className="h-12 w-12 text-muted-foreground/30 mb-3" />
                        <p className="text-sm text-muted-foreground">No pending tasks</p>
                        <Button 
                          variant="outline" 
                          size="sm" 
                          className="mt-4"
                          onClick={() => setScheduleDialogOpen(true)}
                        >
                          <CalendarClock className="h-4 w-4 mr-2" />
                          Schedule Callback
                        </Button>
                      </div>
                    )}
                  </div>
                </TabsContent>
              </Tabs>
            </div>
          </div>
        </div>
      </div>

      {/* Dialogs */}
      <AddNoteDialog
        open={noteDialogOpen}
        onOpenChange={setNoteDialogOpen}
        onSave={handleAddNote}
        leadName={lead.full_name}
      />

      <LogCallDialog
        open={callDialogOpen}
        onOpenChange={setCallDialogOpen}
        onSave={handleSaveCallLog}
        leadName={lead.full_name}
        agentName={agentFullName}
        initialOutcome={pendingCallOutcome}
      />

      <ScheduleCallbackDialog
        open={scheduleDialogOpen}
        onOpenChange={setScheduleDialogOpen}
        onSave={handleScheduleCallback}
        leadName={lead.full_name}
      />

      <TransferLeadDialog
        open={transferDialogOpen}
        onOpenChange={setTransferDialogOpen}
        lead={lead}
        onTransfer={handleTransferLead}
      />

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

      <ComposeEmailDialog
        open={composeEmailOpen}
        onOpenChange={setComposeEmailOpen}
        lead={lead}
        replyTo={emailReplyTo}
        forwardBody={emailForwardBody}
      />
      <WhatsAppComposeDialog open={waOpen} onOpenChange={setWaOpen} lead={lead} onSent={() => setWaRefresh(r => r + 1)} />
    </AppLayout>
  );
};

export default LeadProfile;
