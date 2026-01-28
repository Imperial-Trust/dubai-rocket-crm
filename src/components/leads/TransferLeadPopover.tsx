import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Lead } from '@/types/crm';
import { ArrowRightLeft, Shield, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

interface Agent {
  id: string;
  full_name: string;
  email: string;
  role: string;
  department_name?: string;
}

interface TransferLeadPopoverProps {
  lead: Lead;
  onTransfer: (agentId: string, agentName: string) => void;
}

export function TransferLeadPopover({ lead, onTransfer }: TransferLeadPopoverProps) {
  const [open, setOpen] = useState(false);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      fetchAgents();
    }
  }, [open]);

  const fetchAgents = async () => {
    setLoading(true);
    try {
      // Fetch all active profiles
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

      // Create maps
      const roleMap = new Map(roles?.map(r => [r.user_id, r.role]) || []);
      const deptMap = new Map(departments?.map(d => [d.id, d.name]) || []);

      // Combine data, excluding current assignee
      const combinedAgents: Agent[] = (profiles || [])
        .filter(p => p.id !== lead.assigned_to)
        .map(p => ({
          id: p.id,
          full_name: p.full_name,
          email: p.email,
          role: roleMap.get(p.id) || 'agent',
          department_name: p.department_id ? deptMap.get(p.department_id) : undefined,
        }));

      setAgents(combinedAgents);
    } catch (error) {
      console.error('Error fetching agents:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleTransfer = (agent: Agent) => {
    onTransfer(agent.id, agent.full_name);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-accent hover:text-accent hover:bg-accent/10"
              onClick={(e) => e.stopPropagation()}
            >
              <ArrowRightLeft className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Transfer Lead</TooltipContent>
      </Tooltip>
      <PopoverContent 
        className="w-72 p-0" 
        align="start"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-3 border-b">
          <h4 className="font-medium text-sm">Transfer Lead</h4>
          <p className="text-xs text-muted-foreground mt-1">
            Transfer {lead.full_name} to another team member
          </p>
        </div>
        <div className="max-h-[280px] overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : agents.length === 0 ? (
            <div className="py-6 text-center text-sm text-muted-foreground">
              No other team members available
            </div>
          ) : (
            <div className="py-1">
              {agents.map(agent => (
                <button
                  key={agent.id}
                  className="w-full flex items-center gap-3 px-3 py-2 hover:bg-muted/50 transition-colors text-left"
                  onClick={() => handleTransfer(agent)}
                >
                  <Avatar className="h-8 w-8">
                    <AvatarFallback className="text-xs bg-primary/10 text-primary">
                      {agent.full_name.split(' ').map(n => n[0]).join('')}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{agent.full_name}</p>
                    {agent.department_name && (
                      <p className="text-xs text-muted-foreground truncate">{agent.department_name}</p>
                    )}
                  </div>
                  <Badge variant="outline" className="capitalize text-xs shrink-0">
                    <Shield className="h-3 w-3 mr-1" />
                    {agent.role}
                  </Badge>
                </button>
              ))}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
