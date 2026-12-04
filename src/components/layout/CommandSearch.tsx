import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Command as CommandPrimitive } from "cmdk";
import { Plus, Search } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { leadSearchFilter } from "@/lib/leadSearch";
import { getInitials } from "@/lib/format";
import { StatusPill } from "@/components/crm/StatusPill";
import { useI18n } from "@/i18n";

/** Global search (⌘K / Ctrl+K): finds leads by name, email or phone in any format. */
export function CommandSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const id = setTimeout(() => setDebounced(q), 200);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    if (!open) setQ("");
  }, [open]);

  const filter = leadSearchFilter(debounced);
  const { data = [], isFetching } = useQuery({
    queryKey: ["global-search", filter],
    enabled: open && !!filter,
    staleTime: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leads")
        .select("id, full_name, phone, email, status, do_not_contact")
        .or(filter!)
        .order("last_activity_at", { ascending: false, nullsFirst: false })
        .limit(8);
      if (error) throw error;
      return data ?? [];
    },
  });

  const go = (path: string) => {
    onOpenChange(false);
    navigate(path);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[96px] max-w-[640px] translate-y-0 gap-0 overflow-hidden p-0 shadow-overlay">
        <DialogTitle className="sr-only">{t("top.searchShort")}</DialogTitle>
        <CommandPrimitive shouldFilter={false} className="flex flex-col">
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <CommandPrimitive.Input
              value={q}
              onValueChange={setQ}
              placeholder={t("top.search")}
              className="h-12 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
            />
          </div>
          <CommandPrimitive.List className="max-h-[60vh] overflow-y-auto p-2">
            {!filter && <p className="px-2 py-3 text-sm text-muted-foreground">{t("top.searchHint")}</p>}
            {filter && !isFetching && data.length === 0 && (
              <CommandPrimitive.Empty className="px-2 py-3 text-sm text-muted-foreground">
                {t("top.searchEmpty", undefined, { q: debounced })}
              </CommandPrimitive.Empty>
            )}
            {data.length > 0 && (
              <CommandPrimitive.Group heading={t("top.searchLeads")} className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground">
                {data.map((l) => (
                  <CommandPrimitive.Item
                    key={l.id}
                    value={l.id}
                    onSelect={() => go(`/leads/${l.id}`)}
                    className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 aria-selected:bg-row-selected"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold" aria-hidden="true">
                      {getInitials(l.full_name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{l.full_name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        <bdi dir="ltr" className="num">{l.phone}</bdi>
                        {l.email ? ` · ${l.email}` : ""}
                      </span>
                    </span>
                    <StatusPill status={l.status} doNotContact={!!l.do_not_contact} />
                  </CommandPrimitive.Item>
                ))}
              </CommandPrimitive.Group>
            )}
            <CommandPrimitive.Group heading={t("top.searchActions")} className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground">
              <CommandPrimitive.Item
                value="create-lead"
                onSelect={() => go("/leads?new=1")}
                className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 aria-selected:bg-row-selected"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t("top.createLead")}
              </CommandPrimitive.Item>
            </CommandPrimitive.Group>
          </CommandPrimitive.List>
        </CommandPrimitive>
      </DialogContent>
    </Dialog>
  );
}
