import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ComposeEmailDialog } from "@/components/leads/ComposeEmailDialog";
import { WhatsAppComposeDialog } from "@/components/leads/WhatsAppComposeDialog";
import { useLeadConversation } from "@/hooks/useLeadConversation";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import type { Lead } from "@/types/crm";
import { ConversationThread } from "./ConversationThread";
import { Composer } from "./Composer";

export interface ConversationLead {
  id: string;
  full_name: string;
  phone: string;
  email?: string | null;
  assigned_to?: string | null;
  do_not_contact?: boolean | null;
}

/** The thread for one lead with the reply box under it. Used by the Inbox and the lead profile. */
export function LeadConversationPanel({ lead, className, showFilters = true }: { lead: ConversationLead; className?: string; showFilters?: boolean }) {
  const { user, isAdmin, isManager } = useAuth();
  const qc = useQueryClient();
  const conversation = useLeadConversation(lead.id);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const canMessage = isAdmin || isManager || lead.assigned_to === user?.id;
  // The existing dialogs take the full Lead type; they only read id, name, phone and email.
  const asLead = { ...lead, email: lead.email ?? undefined } as unknown as Lead;

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <ConversationThread
        className="min-h-0 flex-1"
        items={conversation.data}
        isLoading={conversation.isLoading}
        error={conversation.error}
        onRetry={() => void conversation.refetch()}
        showFilters={showFilters}
      />
      <Composer
        leadId={lead.id}
        leadName={lead.full_name}
        hasEmail={!!lead.email}
        leadEmail={lead.email}
        doNotContact={!!lead.do_not_contact}
        canMessage={canMessage}
        onOpenTemplate={() => setTemplateOpen(true)}
        onOpenEmail={() => setEmailOpen(true)}
      />
      <WhatsAppComposeDialog
        open={templateOpen}
        onOpenChange={setTemplateOpen}
        lead={asLead}
        onSent={() => void qc.invalidateQueries({ queryKey: ["conversation", lead.id] })}
      />
      {emailOpen && <ComposeEmailDialog open onOpenChange={(o) => !o && setEmailOpen(false)} lead={asLead} />}
    </div>
  );
}
