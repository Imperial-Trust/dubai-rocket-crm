import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type ThreadKind = "whatsapp" | "call" | "email" | "note" | "task" | "system";

export interface ThreadItem {
  id: string;
  kind: ThreadKind;
  at: string;
  direction: "in" | "out" | "none";
  title?: string;
  body?: string;
  /** Plain-text summary written by AI, shown with an "AI summary" label. */
  aiSummary?: string;
  authorId?: string | null;
  authorType?: string | null;
  meta?: Record<string, unknown> | null;
  source: "activity" | "interaction" | "email";
  due?: string | null;
  completed?: boolean;
}

const callTypes = new Set(["call", "ai_call", "voice"]);

function activityKind(type: string): ThreadKind {
  if (callTypes.has(type)) return "call";
  if (type === "whatsapp") return "whatsapp";
  if (type === "email") return "email";
  if (type === "note") return "note";
  if (type === "task" || type === "meeting") return "task";
  return "system";
}

/**
 * Everything that happened with one lead, newest last: activities, WhatsApp and AI-call
 * interactions, and emails. Updates live through Supabase Realtime.
 */
export function useLeadConversation(leadId: string | undefined) {
  const qc = useQueryClient();
  const key = ["conversation", leadId];

  const query = useQuery({
    queryKey: key,
    enabled: !!leadId,
    queryFn: async (): Promise<ThreadItem[]> => {
      const [acts, inter, mails] = await Promise.all([
        supabase.from("activities").select("*").eq("lead_id", leadId!).order("created_at", { ascending: false }).limit(300),
        supabase
          .from("ai_channel_interactions")
          .select("id, channel, direction, transcript, summary, created_at, status, call_duration_seconds, metadata, ai_model")
          .eq("lead_id", leadId!)
          .order("created_at", { ascending: false })
          .limit(300),
        supabase
          .from("emails")
          .select("id, direction, subject, body_text, from_name, from_address, created_at, status, sent_by")
          .eq("lead_id", leadId!)
          .order("created_at", { ascending: false })
          .limit(100),
      ]);
      if (acts.error) throw acts.error;
      if (inter.error) throw inter.error;
      if (mails.error) throw mails.error;

      const items: ThreadItem[] = [];
      for (const a of acts.data ?? []) {
        items.push({
          id: `a-${a.id}`,
          kind: activityKind(a.type),
          at: a.created_at,
          direction: "none",
          title: a.title,
          body: a.body ?? undefined,
          authorId: a.created_by,
          authorType: a.created_by_type,
          meta: (a.metadata as Record<string, unknown>) ?? null,
          source: "activity",
          due: a.due_date,
          completed: a.completed,
        });
      }
      for (const i of inter.data ?? []) {
        const isWa = i.channel === "whatsapp";
        items.push({
          id: `i-${i.id}`,
          kind: isWa ? "whatsapp" : "call",
          at: i.created_at,
          direction: i.direction === "inbound" ? "in" : "out",
          title: isWa ? undefined : `${i.direction === "inbound" ? "Incoming" : "AI"} call · ${i.status}`,
          body: isWa ? i.transcript ?? "" : undefined,
          aiSummary: !isWa ? i.summary ?? undefined : undefined,
          meta: { ...(i.metadata as Record<string, unknown> | null), duration: i.call_duration_seconds, ai: !!i.ai_model },
          source: "interaction",
        });
      }
      for (const m of mails.data ?? []) {
        items.push({
          id: `e-${m.id}`,
          kind: "email",
          at: m.created_at,
          direction: m.direction === "inbound" ? "in" : "out",
          title: m.subject,
          body: (m.body_text ?? "").slice(0, 600),
          authorId: m.sent_by,
          meta: { from: m.from_name || m.from_address, status: m.status, emailId: m.id },
          source: "email",
        });
      }
      return items.sort((x, y) => x.at.localeCompare(y.at));
    },
  });

  useEffect(() => {
    if (!leadId) return;
    const refresh = () => void qc.invalidateQueries({ queryKey: ["conversation", leadId] });
    const channel = supabase
      .channel(`conversation-${leadId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "activities", filter: `lead_id=eq.${leadId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "ai_channel_interactions", filter: `lead_id=eq.${leadId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "emails", filter: `lead_id=eq.${leadId}` }, refresh)
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [leadId, qc]);

  return query;
}
