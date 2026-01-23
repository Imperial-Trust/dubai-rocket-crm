import { useState } from 'react';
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
import { Lead, User } from '@/types/crm';
import { ArrowRightLeft, Shield } from 'lucide-react';
import { mockUsers } from '@/data/mockData';

interface TransferLeadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lead: Lead;
  onTransfer: (targetUserId: string, notes?: string) => void;
}

export function TransferLeadDialog({
  open,
  onOpenChange,
  lead,
  onTransfer,
}: TransferLeadDialogProps) {
  const [targetUserId, setTargetUserId] = useState<string>('');
  const [notes, setNotes] = useState('');

  const availableUsers = mockUsers.filter(u => u.id !== lead.assigned_to);

  const handleTransfer = () => {
    if (!targetUserId) return;
    onTransfer(targetUserId, notes || undefined);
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
            Transfer Lead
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
            <Select value={targetUserId} onValueChange={setTargetUserId}>
              <SelectTrigger>
                <SelectValue placeholder="Select team member" />
              </SelectTrigger>
              <SelectContent>
                {availableUsers.map(user => (
                  <SelectItem key={user.id} value={user.id}>
                    <div className="flex items-center gap-2">
                      <Avatar className="h-6 w-6">
                        <AvatarFallback className="text-xs">
                          {user.full_name.split(' ').map(n => n[0]).join('')}
                        </AvatarFallback>
                      </Avatar>
                      <span>{user.full_name}</span>
                      <Badge variant="outline" className="ml-2 capitalize text-xs">
                        <Shield className="h-3 w-3 mr-1" />
                        {user.role}
                      </Badge>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Transfer Notes */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Notes (optional)</label>
            <Textarea
              placeholder="Add a note about why you're transferring this lead..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-4">
          <Button variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button onClick={handleTransfer} disabled={!targetUserId}>
            <ArrowRightLeft className="h-4 w-4 mr-2" />
            Transfer Lead
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
