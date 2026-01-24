import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Lead } from '@/types/crm';
import { ArrowRightLeft, Shield, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

interface OrganizationUser {
  id: string;
  full_name: string;
  email: string;
  role: string;
  department_name?: string;
}

interface TransferLeadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lead: Lead;
  onTransfer: (targetUserId: string, targetUserName: string, notes?: string) => void;
}

export function TransferLeadDialog({
  open,
  onOpenChange,
  lead,
  onTransfer,
}: TransferLeadDialogProps) {
  const [targetUserId, setTargetUserId] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [users, setUsers] = useState<OrganizationUser[]>([]);
  const [loading, setLoading] = useState(false);

  // Fetch users from database when dialog opens
  useEffect(() => {
    if (open) {
      fetchUsers();
    }
  }, [open]);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      // Fetch all profiles with their roles
      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select('id, full_name, email, department_id')
        .eq('is_active', true);

      if (profilesError) throw profilesError;

      // Fetch roles for all users
      const { data: roles, error: rolesError } = await supabase
        .from('user_roles')
        .select('user_id, role');

      if (rolesError) throw rolesError;

      // Fetch departments
      const { data: departments, error: deptError } = await supabase
        .from('departments')
        .select('id, name');

      if (deptError) throw deptError;

      // Create a map for roles and departments
      const roleMap = new Map(roles?.map(r => [r.user_id, r.role]) || []);
      const deptMap = new Map(departments?.map(d => [d.id, d.name]) || []);

      // Combine data, excluding current assignee
      const combinedUsers: OrganizationUser[] = (profiles || [])
        .filter(p => p.id !== lead.assigned_to)
        .map(p => ({
          id: p.id,
          full_name: p.full_name,
          email: p.email,
          role: roleMap.get(p.id) || 'agent',
          department_name: p.department_id ? deptMap.get(p.department_id) : undefined,
        }));

      setUsers(combinedUsers);
    } catch (error) {
      console.error('Error fetching users:', error);
    } finally {
      setLoading(false);
    }
  };

  const selectedUser = users.find(u => u.id === targetUserId);

  const handleTransfer = () => {
    if (!targetUserId || !selectedUser) return;
    onTransfer(targetUserId, selectedUser.full_name, notes || undefined);
    setTargetUserId('');
    setNotes('');
    onOpenChange(false);
  };

  const handleClose = () => {
    setTargetUserId('');
    setNotes('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowRightLeft className="h-5 w-5" />
            Transfer Lead to Colleague
          </DialogTitle>
          <DialogDescription>
            Transfer {lead.full_name} to another team member
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-4">
          {/* Current Lead Info */}
          <div className="p-3 rounded-lg bg-muted/50 border">
            <div className="flex items-center gap-3">
              <Avatar className="h-10 w-10">
                <AvatarFallback className="bg-primary/10 text-primary">
                  {lead.full_name.split(' ').map(n => n[0]).join('')}
                </AvatarFallback>
              </Avatar>
              <div>
                <p className="font-medium">{lead.full_name}</p>
                <p className="text-sm text-muted-foreground">{lead.phone}</p>
              </div>
            </div>
          </div>

          {/* Current Agent */}
          {lead.assigned_user && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>Currently assigned to:</span>
              <div className="flex items-center gap-1 font-medium text-foreground">
                <Avatar className="h-5 w-5">
                  <AvatarFallback className="text-xs">
                    {lead.assigned_user.full_name.split(' ').map(n => n[0]).join('')}
                  </AvatarFallback>
                </Avatar>
                {lead.assigned_user.full_name}
              </div>
            </div>
          )}

          {/* Target User Selection */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Transfer to</label>
            {loading ? (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                <span className="ml-2 text-sm text-muted-foreground">Loading team members...</span>
              </div>
            ) : (
              <Select value={targetUserId} onValueChange={setTargetUserId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select team member" />
                </SelectTrigger>
                <SelectContent>
                  {users.length === 0 ? (
                    <div className="p-2 text-sm text-muted-foreground text-center">
                      No other team members available
                    </div>
                  ) : (
                    users.map(user => (
                      <SelectItem key={user.id} value={user.id}>
                        <div className="flex items-center gap-2">
                          <Avatar className="h-6 w-6">
                            <AvatarFallback className="text-xs">
                              {user.full_name.split(' ').map(n => n[0]).join('')}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex flex-col">
                            <span>{user.full_name}</span>
                            {user.department_name && (
                              <span className="text-xs text-muted-foreground">{user.department_name}</span>
                            )}
                          </div>
                          <Badge variant="outline" className="ml-2 capitalize text-xs">
                            <Shield className="h-3 w-3 mr-1" />
                            {user.role}
                          </Badge>
                        </div>
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            )}
          </div>

          {/* Transfer Reason */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Reason for transfer</label>
            <Textarea
              placeholder="e.g., Client prefers Russian speaker, closer to client location..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
            />
            <p className="text-xs text-muted-foreground">
              (e.g., language preference, specialization, availability, location, workload balancing)
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-4">
          <Button variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button onClick={handleTransfer} disabled={!targetUserId || loading}>
            <ArrowRightLeft className="h-4 w-4 mr-2" />
            Transfer Lead
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
