import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { LeadDetailsCard } from '@/components/leads/LeadDetailsCard';
import { LeadStatusSelector } from '@/components/leads/LeadStatusSelector';
import { LeadTimeline } from '@/components/leads/LeadTimeline';
import { QuickActionsBar } from '@/components/leads/QuickActionsBar';
import { AddNoteDialog } from '@/components/leads/AddNoteDialog';
import { LogCallDialog, CallLogData } from '@/components/leads/LogCallDialog';
import { ScheduleCallbackDialog } from '@/components/leads/ScheduleCallbackDialog';
import { TransferLeadDialog } from '@/components/leads/TransferLeadDialog';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { mockLeads, mockActivities, mockUsers } from '@/data/mockData';
import { Lead, LeadStatus, LeadTemperature, CallOutcome, Activity } from '@/types/crm';
import { ArrowLeft, Activity as ActivityIcon, Clock, Bot, ArrowRightLeft, CalendarClock } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';

const LeadProfile = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  // Find the lead
  const initialLead = mockLeads.find((l) => l.id === id);
  
  // Local state for the lead (to simulate updates)
  const [lead, setLead] = useState<Lead | undefined>(initialLead);
  const [activities, setActivities] = useState<Activity[]>(
    mockActivities.filter((a) => a.lead_id === id)
  );
  const [highlightedActivities, setHighlightedActivities] = useState<string[]>([]);
  const [noteDialogOpen, setNoteDialogOpen] = useState(false);
  const [callDialogOpen, setCallDialogOpen] = useState(false);
  const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false);
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [pendingCallOutcome, setPendingCallOutcome] = useState<CallOutcome | undefined>();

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

  const handleStatusChange = (status: LeadStatus) => {
    setLead((prev) => prev ? { ...prev, status } : prev);
    
    // Add activity
    const newActivity: Activity = {
      id: `activity-${Date.now()}`,
      created_at: new Date().toISOString(),
      lead_id: lead.id,
      type: 'status_change',
      title: `Status changed to ${status}`,
      body: `Lead moved from ${lead.status} to ${status}`,
      completed: true,
      created_by: 'user-1',
      created_by_type: 'Human',
      creator: mockUsers[0],
    };
    setActivities((prev) => [newActivity, ...prev]);
    
    toast.success(`Lead status updated to ${status}`);
  };

  const handleTemperatureChange = (temperature: LeadTemperature) => {
    setLead((prev) => prev ? { ...prev, temperature } : prev);
    
    const newActivity: Activity = {
      id: `activity-${Date.now()}`,
      created_at: new Date().toISOString(),
      lead_id: lead.id,
      type: 'note',
      title: `Lead marked as ${temperature}`,
      completed: true,
      created_by: 'user-1',
      created_by_type: 'Human',
      creator: mockUsers[0],
    };
    setActivities((prev) => [newActivity, ...prev]);
    
    toast.success(`Lead temperature set to ${temperature}`);
  };

  const handleCallOutcome = (outcome: CallOutcome) => {
    setPendingCallOutcome(outcome);
    setCallDialogOpen(true);
  };

  const handleSaveCallLog = (data: CallLogData) => {
    const newActivity: Activity = {
      id: `activity-${Date.now()}`,
      created_at: new Date().toISOString(),
      lead_id: lead.id,
      type: 'call',
      title: `Call: ${data.outcome}`,
      body: data.notes || undefined,
      completed: true,
      created_by: 'user-1',
      created_by_type: 'Human',
      creator: mockUsers[0],
      metadata: {
        outcome: data.outcome,
        duration: data.duration || undefined,
        temperature: data.temperature || undefined,
        nextContactDate: data.nextContactDate?.toISOString() || undefined,
      },
    };
    setActivities((prev) => [newActivity, ...prev]);
    
    // Update lead status and temperature if provided
    if (data.outcome === 'Answered') {
      setLead((prev) => {
        if (!prev) return prev;
        return { 
          ...prev, 
          status: data.status || (prev.status === 'New' ? 'Contacted' : prev.status),
          temperature: data.temperature || prev.temperature,
          answered_at: new Date().toISOString(),
          answered_by: 'user-1',
          ai_state: 'HumanTookOver',
        };
      });
    }

    // If next contact date is scheduled, add a task activity
    if (data.nextContactDate) {
      const callbackActivity: Activity = {
        id: `activity-${Date.now() + 1}`,
        created_at: new Date().toISOString(),
        lead_id: lead.id,
        type: 'task',
        title: 'Scheduled Callback',
        body: `Follow-up scheduled for ${format(data.nextContactDate, 'EEEE, MMMM d, yyyy')}`,
        due_date: data.nextContactDate.toISOString(),
        completed: false,
        created_by: 'user-1',
        created_by_type: 'Human',
        creator: mockUsers[0],
      };
      setActivities((prev) => [callbackActivity, ...prev]);
    }
    
    toast.success('Call logged successfully');
  };

  const handleScheduleCallback = (date: Date, time: string, notes?: string) => {
    const newActivity: Activity = {
      id: `activity-${Date.now()}`,
      created_at: new Date().toISOString(),
      lead_id: lead.id,
      type: 'task',
      title: 'Callback Scheduled',
      body: notes || `Follow-up call scheduled for ${format(date, 'EEEE, MMMM d')} at ${time}`,
      due_date: date.toISOString(),
      completed: false,
      created_by: 'user-1',
      created_by_type: 'Human',
      creator: mockUsers[0],
      metadata: {
        scheduled_time: `${format(date, 'MMM d')} at ${time}`,
      },
    };
    setActivities((prev) => [newActivity, ...prev]);
    toast.success(`Callback scheduled for ${format(date, 'MMM d')} at ${time}`);
    setScheduleDialogOpen(false);
  };

  const handleTransferLead = (targetUserId: string, notes?: string) => {
    const targetUser = mockUsers.find(u => u.id === targetUserId);
    if (!targetUser) return;

    const previousUser = lead.assigned_user;
    
    setLead((prev) => prev ? { 
      ...prev, 
      assigned_to: targetUserId,
      assigned_user: targetUser,
    } : prev);
    
    const newActivity: Activity = {
      id: `activity-${Date.now()}`,
      created_at: new Date().toISOString(),
      lead_id: lead.id,
      type: 'system',
      title: 'Lead Transferred',
      body: notes || `Lead transferred from ${previousUser?.full_name || 'Unassigned'} to ${targetUser.full_name}`,
      completed: true,
      created_by: 'user-1',
      created_by_type: 'Human',
      creator: mockUsers[0],
    };
    setActivities((prev) => [newActivity, ...prev]);
    
    toast.success(`Lead transferred to ${targetUser.full_name}`);
  };

  const handleDeleteActivity = (activityId: string) => {
    setActivities((prev) => prev.filter(a => a.id !== activityId));
    setHighlightedActivities((prev) => prev.filter(id => id !== activityId));
    toast.success('Activity deleted');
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
    const phone = lead.phone.replace(/[^0-9]/g, '');
    window.open(`https://wa.me/${phone}`, '_blank');
    toast.success('Opening WhatsApp...');
  };

  const handleEmail = () => {
    if (lead.email) {
      window.open(`mailto:${lead.email}`, '_self');
    }
  };

  const handleSendBrochure = () => {
    toast.info('Brochure panel opening soon...');
  };

  const handleAddNote = (note: string) => {
    const newActivity: Activity = {
      id: `activity-${Date.now()}`,
      created_at: new Date().toISOString(),
      lead_id: lead.id,
      type: 'note',
      title: 'Note added',
      body: note,
      completed: true,
      created_by: 'user-1',
      created_by_type: 'Human',
      creator: mockUsers[0],
    };
    setActivities((prev) => [newActivity, ...prev]);
    toast.success('Note added successfully');
  };

  const handleTakeOver = () => {
    setLead((prev) => prev ? { 
      ...prev, 
      ai_state: 'HumanTookOver',
      answered_at: new Date().toISOString(),
      answered_by: 'user-1',
    } : prev);
    
    const newActivity: Activity = {
      id: `activity-${Date.now()}`,
      created_at: new Date().toISOString(),
      lead_id: lead.id,
      type: 'system',
      title: 'Human took over from AI',
      body: 'Agent took control of this lead from AI assistant',
      completed: true,
      created_by: 'user-1',
      created_by_type: 'Human',
      creator: mockUsers[0],
    };
    setActivities((prev) => [newActivity, ...prev]);
    
    toast.success('You are now handling this lead');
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
          {/* Left Column - Details */}
          <div className="lg:col-span-3 space-y-6">
            <div className="bg-card rounded-xl border p-4">
              <LeadDetailsCard lead={lead} />
            </div>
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
                onWhatsApp={handleWhatsApp}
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
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="timeline" className="gap-2">
                      <ActivityIcon className="h-4 w-4" />
                      Timeline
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
                      <LeadTimeline 
                        activities={activities} 
                        onDeleteActivity={handleDeleteActivity}
                        onHighlightActivity={handleHighlightActivity}
                        highlightedActivities={highlightedActivities}
                      />
                    </div>
                  </ScrollArea>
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
    </AppLayout>
  );
};

export default LeadProfile;
