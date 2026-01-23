import { useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { LeadDetailsCard } from '@/components/leads/LeadDetailsCard';
import { LeadStatusSelector } from '@/components/leads/LeadStatusSelector';
import { LeadTimeline } from '@/components/leads/LeadTimeline';
import { QuickActionsBar } from '@/components/leads/QuickActionsBar';
import { AddNoteDialog } from '@/components/leads/AddNoteDialog';
import { LogCallDialog } from '@/components/leads/LogCallDialog';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { mockLeads, mockActivities, mockUsers } from '@/data/mockData';
import { Lead, LeadStatus, LeadTemperature, CallOutcome, Activity } from '@/types/crm';
import { ArrowLeft, Activity as ActivityIcon, User, Clock, Bot } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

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
  const [noteDialogOpen, setNoteDialogOpen] = useState(false);
  const [callDialogOpen, setCallDialogOpen] = useState(false);
  const [pendingCallOutcome, setPendingCallOutcome] = useState<CallOutcome | undefined>();

  if (!lead) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center h-[60vh] text-center">
          <User className="h-16 w-16 text-muted-foreground/30 mb-4" />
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

  const handleSaveCallLog = (outcome: CallOutcome, notes: string, duration?: string) => {
    const newActivity: Activity = {
      id: `activity-${Date.now()}`,
      created_at: new Date().toISOString(),
      lead_id: lead.id,
      type: 'call',
      title: `Call: ${outcome}`,
      body: notes || undefined,
      completed: true,
      created_by: 'user-1',
      created_by_type: 'Human',
      creator: mockUsers[0],
      metadata: {
        outcome,
        duration: duration || undefined,
      },
    };
    setActivities((prev) => [newActivity, ...prev]);
    
    // Update lead status if answered
    if (outcome === 'Answered' && lead.status === 'New') {
      setLead((prev) => prev ? { 
        ...prev, 
        status: 'Contacted',
        answered_at: new Date().toISOString(),
        answered_by: 'user-1',
        ai_state: 'HumanTookOver',
      } : prev);
    }
    
    toast.success('Call logged successfully');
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
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex-1">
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
                onScheduleMeeting={() => toast.info('Schedule meeting coming soon...')}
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
                      <LeadTimeline activities={activities} />
                    </div>
                  </ScrollArea>
                </TabsContent>
                <TabsContent value="tasks" className="m-0 p-4">
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <Clock className="h-12 w-12 text-muted-foreground/30 mb-3" />
                    <p className="text-sm text-muted-foreground">No pending tasks</p>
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
    </AppLayout>
  );
};

export default LeadProfile;