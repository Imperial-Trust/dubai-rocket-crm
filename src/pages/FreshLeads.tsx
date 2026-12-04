import { WhatsAppComposeDialog } from '@/components/leads/WhatsAppComposeDialog';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { LeadsTable } from '@/components/leads/LeadsTable';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import { Search, Filter, Plus, RefreshCw, Loader2, FileSpreadsheet, Trash2, MessageCircle, Mail, Phone } from 'lucide-react';
import { Lead, LeadSource, LeadStatus } from '@/types/crm';
import { AddLeadDialog } from '@/components/leads/AddLeadDialog';
import { ComposeEmailDialog } from '@/components/leads/ComposeEmailDialog';
import { ExcelImportDialog } from '@/components/email/ExcelImportDialog';
import { useLeads } from '@/hooks/useLeads';
import { toast } from 'sonner';

const FreshLeads = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<LeadStatus | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<LeadSource | 'all'>('all');
  const [searchParams, setSearchParams] = useSearchParams();
  const [addLeadOpen, setAddLeadOpen] = useState(() => searchParams.get('new') === '1');
  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setAddLeadOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);
  const [importOpen, setImportOpen] = useState(false);
  const [emailLead, setEmailLead] = useState<Lead | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const { leads, loading, createLead, updateLead, deleteLeads, refetch } = useLeads();

  const filteredLeads = leads.filter((lead) => {
    const matchesSearch = lead.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      lead.phone.includes(searchQuery) ||
      lead.email?.toLowerCase().includes(searchQuery.toLowerCase());
    
    const matchesStatus = statusFilter === 'all' || lead.status === statusFilter;
    const matchesSource = sourceFilter === 'all' || lead.source === sourceFilter;

    return matchesSearch && matchesStatus && matchesSource;
  }).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const handleCall = (lead: Lead) => {
    window.open(`tel:${lead.phone}`, '_self');
  };

  const [waLead, setWaLead] = useState<Lead | null>(null);
  const handleWhatsApp = (lead: Lead) => {
    setWaLead(lead);
  };

  const handleEmail = (lead: Lead) => {
    if (lead.email) {
      setEmailLead(lead);
    } else {
      toast.error('This lead has no email address');
    }
  };

  const handleAddLead = async (leadData: Partial<Lead>) => {
    const newLead = await createLead(leadData);
    if (newLead) {
      setAddLeadOpen(false);
    }
  };

  const handleTransfer = async (lead: Lead, agentId: string, agentName: string) => {
    const updated = await updateLead(lead.id, { assigned_to: agentId });
    if (updated) {
      toast.success(`Lead transferred to ${agentName}`);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    setIsDeleting(true);
    const success = await deleteLeads(Array.from(selectedIds));
    if (success) {
      setSelectedIds(new Set());
    }
    setIsDeleting(false);
    setDeleteConfirmOpen(false);
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Fresh Leads</h1>
            <p className="text-muted-foreground">
              {loading ? 'Loading...' : `${filteredLeads.length} leads in queue`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button 
              variant="outline" 
              size="icon"
              onClick={() => refetch()}
              disabled={loading}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
            </Button>
            <Button
              variant="outline"
              onClick={() => setImportOpen(true)}
            >
              <FileSpreadsheet className="h-4 w-4 mr-2" />
              Import Leads
            </Button>
            <Button 
              className="bg-accent text-accent-foreground hover:bg-accent/90"
              onClick={() => setAddLeadOpen(true)}
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Lead
            </Button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Search leads by name, phone, or email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="flex gap-2">
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as LeadStatus | 'all')}>
              <SelectTrigger className="w-[140px]">
                <Filter className="h-4 w-4 mr-2" />
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="New">New</SelectItem>
                <SelectItem value="Contacted">Contacted</SelectItem>
                <SelectItem value="Qualified">Qualified</SelectItem>
                <SelectItem value="Meeting">Meeting</SelectItem>
                <SelectItem value="Negotiation">Negotiation</SelectItem>
                <SelectItem value="Won">Won</SelectItem>
                <SelectItem value="Lost">Lost</SelectItem>
                <SelectItem value="Ready to call">Ready to call</SelectItem>
                <SelectItem value="Called">Called</SelectItem>
              </SelectContent>
            </Select>
            <Select value={sourceFilter} onValueChange={(v) => setSourceFilter(v as LeadSource | 'all')}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="Source" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sources</SelectItem>
                <SelectItem value="Meta">Meta</SelectItem>
                <SelectItem value="Google">Google</SelectItem>
                <SelectItem value="TikTok">TikTok</SelectItem>
                <SelectItem value="Referral">Referral</SelectItem>
                <SelectItem value="Website">Website</SelectItem>
                <SelectItem value="WhatsApp">WhatsApp</SelectItem>
                <SelectItem value="Other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Loading State */}
        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3, 4, 5].map(i => (
              <div key={i} className="flex items-center gap-4 p-4 border rounded-lg">
                <Skeleton className="h-10 w-10 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-3 w-1/4" />
                </div>
                <Skeleton className="h-8 w-20" />
              </div>
            ))}
          </div>
        ) : (
          <>
            {/* Bulk Actions Bar */}
            {selectedIds.size > 0 && (
              <div className="flex items-center gap-3 p-3 bg-muted/50 border rounded-lg">
                <span className="text-sm font-medium">
                  {selectedIds.size} lead{selectedIds.size > 1 ? 's' : ''} selected
                </span>
                <div className="flex items-center gap-1 border-l pl-3">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const selectedLeads = filteredLeads.filter(l => selectedIds.has(l.id));
                      const phones = selectedLeads.map(l => l.phone.replace(/[^0-9]/g, '')).filter(Boolean);
                      if (phones.length > 0) {
                        // Navigate to bulk WhatsApp page with selected lead IDs
                        const params = new URLSearchParams();
                        selectedLeads.forEach(l => params.append('ids', l.id));
                        window.location.href = `/whatsapp-bulk?${params.toString()}`;
                      }
                    }}
                    title="Bulk WhatsApp"
                  >
                    <MessageCircle className="h-4 w-4 mr-1" />
                    WhatsApp
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const selectedLeads = filteredLeads.filter(l => selectedIds.has(l.id) && l.email);
                      if (selectedLeads.length === 0) {
                        toast.error('None of the selected leads have email addresses');
                        return;
                      }
                      const params = new URLSearchParams();
                      selectedLeads.forEach(l => params.append('ids', l.id));
                      window.location.href = `/campaigns?${params.toString()}`;
                    }}
                    title="Bulk Email"
                  >
                    <Mail className="h-4 w-4 mr-1" />
                    Email
                  </Button>
                </div>
                <div className="flex items-center gap-1 border-l pl-3">
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setDeleteConfirmOpen(true)}
                  >
                    <Trash2 className="h-4 w-4 mr-1" />
                    Delete
                  </Button>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedIds(new Set())}
                  className="ml-auto"
                >
                  Clear
                </Button>
              </div>
            )}

            {/* Leads Table */}
            <LeadsTable
              leads={filteredLeads}
              onCall={handleCall}
              onWhatsApp={handleWhatsApp}
              onEmail={handleEmail}
              onTransfer={handleTransfer}
              selectable
              selectedIds={selectedIds}
              onSelectionChange={setSelectedIds}
            />

            {filteredLeads.length === 0 && (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="rounded-full bg-muted p-4 mb-4">
                  <Search className="h-8 w-8 text-muted-foreground" />
                </div>
                <h3 className="text-lg font-medium">No leads found</h3>
                <p className="text-sm text-muted-foreground mt-1">
                  {leads.length === 0 
                    ? 'Start by adding your first lead' 
                    : 'Try adjusting your search or filter criteria'}
                </p>
                {leads.length === 0 && (
                  <Button 
                    className="mt-4"
                    onClick={() => setAddLeadOpen(true)}
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add Your First Lead
                  </Button>
                )}
              </div>
            )}
          </>
        )}

        <AddLeadDialog 
          open={addLeadOpen} 
          onOpenChange={setAddLeadOpen}
          onLeadAdded={handleAddLead}
        />

        {emailLead && (
          <ComposeEmailDialog
            open={!!emailLead}
            onOpenChange={(open) => { if (!open) setEmailLead(null); }}
            lead={emailLead}
          />
        )}

        <ExcelImportDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          mode="leads"
          onImportComplete={() => refetch()}
        />
        <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {selectedIds.size} lead{selectedIds.size > 1 ? 's' : ''}?</AlertDialogTitle>
              <AlertDialogDescription>
                This action cannot be undone. All data associated with the selected leads will be permanently deleted.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleBulkDelete}
                disabled={isDeleting}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {isDeleting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Trash2 className="h-4 w-4 mr-1" />}
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      <WhatsAppComposeDialog open={!!waLead} onOpenChange={(o) => !o && setWaLead(null)} lead={waLead} />
    </AppLayout>
  );
};

export default FreshLeads;
