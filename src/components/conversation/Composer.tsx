import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { FileText, Loader2, Mail, MessageCircle, Send, StickyNote } from "lucide-react";
import { Link } from "react-router-dom";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { renderTemplate, useCompanySetting, useTemplates } from "@/hooks/useCrmTables";
import { replySubject, textToEmailHtml } from "@/lib/emailBody";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";

type Mode = "whatsapp" | "email" | "note";

interface Props {
  leadId: string;
  leadName: string;
  hasEmail: boolean;
  /** The lead's address, for inline email replies. */
  leadEmail?: string | null;
  doNotContact?: boolean;
  /** Owner, manager or admin: the WhatsApp sender refuses everyone else. */
  canMessage: boolean;
  onOpenTemplate: () => void;
  onOpenEmail: () => void;
  className?: string;
}

async function readError(error: unknown) {
  if (error instanceof FunctionsHttpError) {
    try {
      return (await error.context.json())?.error ?? "Request failed";
    } catch {
      return "Request failed";
    }
  }
  return error instanceof Error ? error.message : "Request failed";
}

/** Reply box under the conversation: WhatsApp free text inside the 24-hour window, notes, and a jump to the email editor. */
export function Composer({ leadId, leadName, hasEmail, leadEmail, doNotContact, canMessage, onOpenTemplate, onOpenEmail, className }: Props) {
  const { t } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [mode, setMode] = useState<Mode>(canMessage && !doNotContact ? "whatsapp" : "note");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const [subject, setSubject] = useState("");
  // The newest email from this lead, so a reply stays in the same thread.
  const lastInbound = useQuery({
    queryKey: ["last-inbound-email", leadId],
    enabled: mode === "email" && hasEmail,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("emails")
        .select("subject, resend_message_id, thread_id")
        .eq("lead_id", leadId)
        .eq("direction", "inbound")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const signature = useQuery({
    queryKey: ["my-email-signature", user?.id],
    enabled: mode === "email" && !!user,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("email_signature").eq("id", user!.id).maybeSingle();
      return data?.email_signature ?? null;
    },
  });
  useEffect(() => {
    if (mode === "email") setSubject((cur) => cur || replySubject(lastInbound.data?.subject));
  }, [mode, lastInbound.data]);
  const templates = useTemplates();
  const company = useCompanySetting<{ name?: string }>("company");
  const usable = (templates.data ?? []).filter((x) => (mode === "whatsapp" ? x.channel === "whatsapp" || x.channel === "snippet" : x.channel === "snippet"));
  const insertTemplate = (body: string) => {
    const filled = renderTemplate(body, {
      first_name: leadName.split(/\s+/)[0],
      full_name: leadName,
      agent_name: (user?.user_metadata?.full_name as string | undefined) ?? undefined,
      company: company.data?.name,
    });
    setText((cur) => (cur.trim() ? `${cur}\n${filled}` : filled));
  };

  useEffect(() => {
    setText("");
    setSubject("");
  }, [leadId]);

  const status = useQuery({
    queryKey: ["wa-status", leadId],
    enabled: mode === "whatsapp" && canMessage && !doNotContact,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("send-whatsapp", { body: { action: "status", leadId } });
      if (error) throw new Error(await readError(error));
      return data as { canSend: boolean; doNotContact: boolean; windowOpen: boolean; windowExpiresAt: string | null };
    },
  });

  const windowOpen = !!status.data?.windowOpen;
  const hoursLeft = status.data?.windowExpiresAt
    ? Math.max(0, Math.round((new Date(status.data.windowExpiresAt).getTime() - Date.now()) / 3_600_000))
    : null;

  const submit = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      if (mode === "email") {
        if (!leadEmail) throw new Error(t("email.noEmail"));
        if (!subject.trim()) throw new Error(t("email.subject"));
        // The sender comes from the caller's profile on the server, so no "from" is sent.
        const { error } = await supabase.functions.invoke("send-email", {
          body: {
            to: leadEmail,
            subject: subject.trim(),
            text: body,
            html: textToEmailHtml(body, signature.data),
            leadId,
            inReplyTo: lastInbound.data?.resend_message_id ?? undefined,
            threadId: lastInbound.data?.thread_id ?? undefined,
          },
        });
        if (error) throw new Error(await readError(error));
        toast.success(t("email.sent"));
        setSubject("");
      } else if (mode === "whatsapp") {
        const { error } = await supabase.functions.invoke("send-whatsapp", { body: { leadId, message: body } });
        if (error) throw new Error(await readError(error));
        toast.success(t("composer.sent"));
      } else {
        const { error } = await supabase.from("activities").insert({
          lead_id: leadId,
          type: "note",
          title: "Note",
          body,
          completed: true,
          created_by: user?.id ?? null,
          created_by_type: "Human",
        });
        if (error) throw error;
        toast.success(t("composer.noteSaved"));
      }
      setText("");
      void qc.invalidateQueries({ queryKey: ["conversation", leadId] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const modes: { key: Mode; label: string; icon: typeof Send; disabled?: boolean }[] = [
    { key: "whatsapp", label: t("composer.whatsapp"), icon: MessageCircle, disabled: !canMessage || doNotContact },
    { key: "email", label: t("composer.email"), icon: Mail, disabled: !hasEmail || doNotContact },
    { key: "note", label: t("composer.note"), icon: StickyNote },
  ];

  return (
    <div className={cn("border-t bg-card px-4 pb-3 pt-2.5", className)}>
      <div className="mb-2 flex flex-wrap items-center gap-1.5" role="tablist" aria-label={t("composer.channel")}>
        {modes.map((m) => (
          <button
            key={m.key}
            type="button"
            role="tab"
            aria-selected={mode === m.key}
            disabled={m.disabled}
            onClick={() => setMode(m.key)}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border bg-card px-3 text-sm text-text-2 disabled:opacity-40 aria-selected:border-primary aria-selected:bg-primary aria-selected:text-primary-foreground"
          >
            <m.icon className="h-4 w-4" aria-hidden="true" />
            {m.label}
          </button>
        ))}
        {mode === "whatsapp" && canMessage && (
          <span className={cn("ms-auto text-xs", windowOpen ? "text-success" : "text-warning")}>
            {status.isLoading
              ? t("composer.checking")
              : windowOpen
                ? `${t("composer.windowOpen")}${hoursLeft != null ? ` · ${hoursLeft} h` : ""}`
                : t("composer.windowClosed")}
          </span>
        )}
      </div>

      {doNotContact && mode !== "note" ? (
        <p className="text-sm text-destructive">{t("composer.dnc")}</p>
      ) : mode === "whatsapp" && !status.isLoading && !windowOpen ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex-1 text-sm text-muted-foreground">{status.error ? String((status.error as Error).message) : t("composer.templateHint")}</p>
          <Button onClick={onOpenTemplate}>
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            {t("composer.chooseTemplate")}
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-wrap items-end gap-2 rounded-xl border border-input bg-card p-2 ps-3 focus-within:ring-2 focus-within:ring-ring"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {mode === "email" && (
            <div className="flex w-full flex-col gap-1 border-b pb-2">
              <label className="sr-only" htmlFor={`subject-${leadId}`}>{t("email.subject")}</label>
              <input
                id={`subject-${leadId}`}
                dir="auto"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={t("email.subject")}
                className="bg-transparent text-base font-medium outline-none placeholder:text-muted-foreground sm:text-sm"
              />
            </div>
          )}
          <textarea
            dir="auto"
            rows={mode === "email" ? 4 : 2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "/" && !text) {
                e.preventDefault();
                setTplOpen(true);
                return;
              }
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void submit();
              }
            }}
            aria-label={mode === "note" ? t("composer.placeholderNote") : mode === "email" ? `${t("email.body")} · ${leadName}` : `${t("composer.placeholderWa")} · ${leadName}`}
            placeholder={mode === "note" ? t("composer.placeholderNote") : mode === "email" ? t("email.body") : t("composer.placeholderWa")}
            className="min-h-[44px] min-w-0 flex-1 resize-none bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
            disabled={mode === "whatsapp" && status.isLoading}
          />
          <DropdownMenu open={tplOpen} onOpenChange={setTplOpen}>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon" aria-label={t("tpl.insert")}>
                <FileText className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 w-72 overflow-y-auto">
              <DropdownMenuLabel>{t("tpl.insert")}</DropdownMenuLabel>
              {usable.length === 0 ? (
                <p className="px-2 py-1.5 text-sm text-muted-foreground">{t("tpl.none")}</p>
              ) : (
                usable.map((x) => (
                  <DropdownMenuItem key={x.id} onClick={() => insertTemplate(x.body)} className="flex flex-col items-start gap-0.5">
                    <span className="font-medium">{x.name}</span>
                    <span dir="auto" className="line-clamp-1 text-xs text-muted-foreground">{x.body}</span>
                  </DropdownMenuItem>
                ))
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link to="/settings/templates">{t("tpl.manage")}</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button type="submit" disabled={!text.trim() || busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />}
            {mode === "note" ? t("composer.saveNote") : mode === "email" ? t("email.send") : t("composer.send")}
          </Button>
        </form>
      )}
      <p className="mt-1.5 hidden text-xs text-muted-foreground sm:block">
        <kbd className="rounded border px-1">Ctrl/⌘</kbd> + <kbd className="rounded border px-1">Enter</kbd> {t("composer.hintSend")}
        {mode === "email" && (
          <button type="button" onClick={onOpenEmail} className="ms-3 text-link hover:underline">
            {t("email.fullEditor")}
          </button>
        )}
      </p>
    </div>
  );
}
