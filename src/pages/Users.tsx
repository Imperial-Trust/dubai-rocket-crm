import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { mockUsers, mockLeads } from '@/data/mockData';
import { User, Lead } from '@/types/crm';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { 
  Users as UsersIcon, 
  Search, 
  Phone, 
  Mail, 
  Shield, 
  Bot, 
  ArrowRightLeft,
  UserCheck,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

const roleColors: Record<string, string> = {
  admin: 'bg-destructive/10 text-destructive border-destructive/20',
  manager: 'bg-primary/10 text-primary border-primary/20',
  agent: 'bg-success/10 text-success border-success/20',
};

const Users = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [users] = useState<User[]>(mockUsers);
  const [leads, setLeads] = useState<Lead[]>(mockLeads);
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [targetUserId, setTargetUserId] = useState<string>('');

  // Filter users by search
  const filteredUsers = users.filter(user => 
    user.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    user.email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Get leads for a specific user
  const getLeadsForUser = (userId: string) => {
    return leads.filter(lead => lead.assigned_to === userId);
  };

  // Handle transfer lead
  const handleTransferLead = () => {
    if (!selectedLead || !targetUserId) return;

    const targetUser = users.find(u => u.id === targetUserId);
    if (!targetUser) return;

    setLeads(prev => prev.map(lead => 
      lead.id === selectedLead.id 
        ? { ...lead, assigned_to: targetUserId, assigned_user: targetUser }
        : lead
    ));

    toast.success(`Lead "${selectedLead.full_name}" transferred to ${targetUser.full_name}`);
    setTransferDialogOpen(false);
    setSelectedLead(null);
    setTargetUserId('');
  };

  // Open transfer dialog for a specific lead
  const openTransferDialog = (user: User, lead: Lead) => {
    setSelectedUser(user);
    setSelectedLead(lead);
    setTransferDialogOpen(true);
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <UsersIcon className="h-6 w-6" />
              Team Members
            </h1>
            <p className="text-muted-foreground mt-1">
              Manage agents and transfer leads between team members
            </p>
          </div>
        </div>

        {/* Search */}
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search users..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>

        {/* Users Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredUsers.map(user => {
            const userLeads = getLeadsForUser(user.id);
            return (
              <Card key={user.id} className="relative overflow-hidden">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <Avatar className="h-12 w-12">
                        <AvatarFallback className="bg-primary/10 text-primary text-lg">
                          {user.full_name.split(' ').map(n => n[0]).join('')}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <CardTitle className="text-lg">{user.full_name}</CardTitle>
                        <div className="flex items-center gap-2 mt-1">
                          <Badge 
                            variant="outline" 
                            className={cn('capitalize', roleColors[user.role])}
                          >
                            <Shield className="h-3 w-3 mr-1" />
                            {user.role}
                          </Badge>
                          {user.ai_enabled_user && (
                            <Badge variant="outline" className="bg-accent/10 text-accent border-accent/20">
                              <Bot className="h-3 w-3 mr-1" />
                              AI
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className={cn(
                      'h-3 w-3 rounded-full',
                      user.is_active ? 'bg-success' : 'bg-muted'
                    )} />
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Contact Info */}
                  <div className="space-y-2 text-sm">
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Mail className="h-4 w-4" />
                      <span className="truncate">{user.email}</span>
                    </div>
                    {user.phone_optional && (
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Phone className="h-4 w-4" />
                        <span>{user.phone_optional}</span>
                      </div>
                    )}
                  </div>

                  {/* Assigned Leads */}
                  <div className="border-t pt-4">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-sm font-medium">Assigned Leads</span>
                      <Badge variant="secondary">{userLeads.length}</Badge>
                    </div>
                    {userLeads.length > 0 ? (
                      <div className="space-y-2 max-h-48 overflow-y-auto">
                        {userLeads.map(lead => (
                          <div 
                            key={lead.id} 
                            className="flex items-center justify-between p-2 rounded-lg bg-muted/50 hover:bg-muted transition-colors"
                          >
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              <Avatar className="h-7 w-7">
                                <AvatarFallback className="text-xs bg-primary/10 text-primary">
                                  {lead.full_name.split(' ').map(n => n[0]).join('')}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <p className="text-sm font-medium truncate">{lead.full_name}</p>
                                <p className="text-xs text-muted-foreground">{lead.status}</p>
                              </div>
                            </div>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 shrink-0"
                              onClick={() => openTransferDialog(user, lead)}
                            >
                              <ArrowRightLeft className="h-4 w-4" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-4 text-sm text-muted-foreground">
                        <UserCheck className="h-8 w-8 mx-auto mb-2 opacity-30" />
                        No leads assigned
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {filteredUsers.length === 0 && (
          <div className="text-center py-12">
            <UsersIcon className="h-12 w-12 text-muted-foreground/30 mx-auto mb-3" />
            <p className="text-muted-foreground">No users found</p>
          </div>
        )}
      </div>

      {/* Transfer Lead Dialog */}
      <Dialog open={transferDialogOpen} onOpenChange={setTransferDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RefreshCw className="h-5 w-5" />
              Transfer Lead
            </DialogTitle>
            <DialogDescription>
              Transfer "{selectedLead?.full_name}" from {selectedUser?.full_name} to another team member
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-4">
            {selectedLead && (
              <div className="p-3 rounded-lg bg-muted/50 border">
                <div className="flex items-center gap-3">
                  <Avatar className="h-10 w-10">
                    <AvatarFallback className="bg-primary/10 text-primary">
                      {selectedLead.full_name.split(' ').map(n => n[0]).join('')}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="font-medium">{selectedLead.full_name}</p>
                    <p className="text-sm text-muted-foreground">{selectedLead.phone}</p>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium">Transfer to</label>
              <Select value={targetUserId} onValueChange={setTargetUserId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select team member" />
                </SelectTrigger>
                <SelectContent>
                  {users
                    .filter(u => u.id !== selectedUser?.id)
                    .map(user => (
                      <SelectItem key={user.id} value={user.id}>
                        <div className="flex items-center gap-2">
                          <Avatar className="h-6 w-6">
                            <AvatarFallback className="text-xs">
                              {user.full_name.split(' ').map(n => n[0]).join('')}
                            </AvatarFallback>
                          </Avatar>
                          <span>{user.full_name}</span>
                          <Badge variant="outline" className="ml-2 capitalize text-xs">
                            {user.role}
                          </Badge>
                        </div>
                      </SelectItem>
                    ))
                  }
                </SelectContent>
              </Select>
            </div>

            <div className="flex justify-end gap-2 pt-4">
              <Button variant="outline" onClick={() => setTransferDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleTransferLead} disabled={!targetUserId}>
                <ArrowRightLeft className="h-4 w-4 mr-2" />
                Transfer Lead
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
};

export default Users;
