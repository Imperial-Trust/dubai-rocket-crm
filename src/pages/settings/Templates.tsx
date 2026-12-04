import { useState } from "react";
import { toast } from "sonner";
import { FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { SettingsTabs } from "@/components/layout/SectionTabs";
import { EmptyState, ErrorState, LoadingRows } from "@/components/crm/States";
import { ConfirmDelete } from "@/components/crm/ConfirmDelete";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { usePrivileged, useTemplates, useTemplateWrites, type MessageTemplate } from "@/hooks/useCrmTables";
import { useI18n } from "@/i18n";

const CHANNELS = ["whatsapp", "email", "snippet"] as const;
const LANGS = ["en", "ar", "ru", "zh", "other"] as const;

type Draft = { id?: string; channel: string; name: string; language: string; subject: string; body: string; whatsapp_template_name: string; shared: boolean };

export default function Templates() {
  const { t } = useI18n();
  const { user } = useAuth();
  const privileged = usePrivileged();
  const list = useTemplates();
  const { create, update, remove } = useTemplateWrites();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toDelete, setToDelete] = useState<MessageTemplate | null>(null);

  const open = (tpl?: MessageTemplate) =>
    setDraft(
      tpl
        ? { id: tpl.id, channel: tpl.channel, name: tpl.name, language: tpl.language, subject: tpl.subject ?? "", body: tpl.body, whatsapp_template_name: tpl.whatsapp_template_name ?? "", shared: tpl.shared }
        : { channel: "whatsapp", name: "", language: "en", subject: "", body: "", whatsapp_template_name: "", shared: privileged },
    );

  const canEdit = (tpl: MessageTemplate) => privileged || (!tpl.shared && tpl.created_by === user?.id);

  const rows = list.data ?? [];

  const save = async () => {
    if (!draft || !draft.name.trim() || !draft.body.trim()) return;
    const row = {
      channel: draft.channel,
      name: draft.name.trim(),
      language: draft.language,
      subject: draft.channel === "email" ? draft.subject.trim() || null : null,
      body: draft.body,
      whatsapp_template_name: draft.channel === "whatsapp" ? draft.whatsapp_template_name.trim() || null : null,
      shared: privileged ? draft.shared : false,
    };
    try {
      if (draft.id) await update.mutateAsync({ id: draft.id, patch: row });
      else await create.mutateAsync(row);
      toast.success(t("tpl.saved"));
      setDraft(null);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <AppLayout pageTitle={t("settings.templates")}>
      <SettingsTabs />
      <div className="max-w-4xl space-y-4">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold">{t("tpl.title")}</h2>
          {rows.length > 0 && (
            <Button variant="primary" className="ms-auto" onClick={() => open()}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("tpl.add")}
            </Button>
          )}
        </div>
        <div className="overflow-hidden rounded-xl border bg-card">
          {list.isLoading ? (
            <LoadingRows rows={4} />
          ) : list.error ? (
            <div className="p-4"><ErrorState error={list.error} onRetry={() => void list.refetch()} /></div>
          ) : rows.length === 0 ? (
            <EmptyState icon={FileText} title={t("tpl.emptyTitle")} body={t("tpl.emptyBody")} action={<Button variant="primary" onClick={() => open()}>{t("tpl.add")}</Button>} />
          ) : (
            <ul className="divide-y">
              {rows.map((tpl) => (
                <li key={tpl.id} className="flex items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{tpl.name}</span>
                      <span className="rounded bg-secondary px-1.5 text-xs">{t(`tpl.ch.${tpl.channel}`)}</span>
                      <span className="rounded bg-secondary px-1.5 text-xs">{t(`lang.${tpl.language}`)}</span>
                      {!tpl.shared && <span className="text-xs text-muted-foreground">{t("tpl.personal")}</span>}
                    </p>
                    <p dir="auto" className="mt-0.5 line-clamp-2 whitespace-pre-wrap text-sm text-text-2">{tpl.body}</p>
                  </div>
                  {canEdit(tpl) && (
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon-sm" onClick={() => open(tpl)} aria-label={`${t("common.edit")} ${tpl.name}`}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon-sm" onClick={() => setToDelete(tpl)} aria-label={`${t("common.delete")} ${tpl.name}`}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{draft?.id ? t("tpl.edit") : t("tpl.add")}</DialogTitle>
          </DialogHeader>
          {draft && (
            <form
              id="tpl-form"
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="tpl-name">{t("tpl.name")}</Label>
                <Input id="tpl-name" required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="tpl-channel">{t("tpl.channel")}</Label>
                  <Select value={draft.channel} onValueChange={(v) => setDraft({ ...draft, channel: v })}>
                    <SelectTrigger id="tpl-channel"><SelectValue /></SelectTrigger>
                    <SelectContent>{CHANNELS.map((c) => <SelectItem key={c} value={c}>{t(`tpl.ch.${c}`)}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="tpl-lang">{t("tpl.language")}</Label>
                  <Select value={draft.language} onValueChange={(v) => setDraft({ ...draft, language: v })}>
                    <SelectTrigger id="tpl-lang"><SelectValue /></SelectTrigger>
                    <SelectContent>{LANGS.map((l) => <SelectItem key={l} value={l}>{t(`lang.${l}`)}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              {draft.channel === "email" && (
                <div className="space-y-1.5">
                  <Label htmlFor="tpl-subject">{t("tpl.subject")}</Label>
                  <Input id="tpl-subject" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="tpl-body">{t("tpl.body")}</Label>
                <Textarea id="tpl-body" required dir="auto" rows={6} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} aria-describedby="tpl-body-hint" />
                <p id="tpl-body-hint" className="text-xs text-muted-foreground" dir="ltr">{t("tpl.bodyHint")}</p>
              </div>
              {draft.channel === "whatsapp" && (
                <div className="space-y-1.5">
                  <Label htmlFor="tpl-wa">{t("tpl.waName")}</Label>
                  <Input id="tpl-wa" dir="ltr" value={draft.whatsapp_template_name} onChange={(e) => setDraft({ ...draft, whatsapp_template_name: e.target.value })} />
                </div>
              )}
              <div className="flex items-center gap-3">
                <Switch id="tpl-shared" checked={draft.shared} disabled={!privileged} onCheckedChange={(v) => setDraft({ ...draft, shared: v })} />
                <Label htmlFor="tpl-shared">{t("tpl.shared")}</Label>
              </div>
              {!privileged && <p className="text-xs text-muted-foreground">{t("tpl.sharedHint")}</p>}
            </form>
          )}
          <DialogFooter>
            <Button variant="secondary" onClick={() => setDraft(null)}>{t("common.cancel")}</Button>
            <Button type="submit" form="tpl-form" disabled={create.isPending || update.isPending}>{t("common.save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDelete
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={t("tpl.deleteTitle")}
        body={t("tpl.deleteBody")}
        onConfirm={() => toDelete && remove.mutateAsync(toDelete.id).then(() => toast.success(t("tpl.deleted"))).catch((e: Error) => toast.error(e.message))}
      />
    </AppLayout>
  );
}
