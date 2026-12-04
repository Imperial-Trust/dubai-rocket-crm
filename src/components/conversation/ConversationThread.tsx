import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, Info, Mail, MessageCircle, MessagesSquare, Phone, Sparkles, StickyNote } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n";
import { useTeamDirectory } from "@/hooks/useTeamDirectory";
import type { ThreadItem, ThreadKind } from "@/hooks/useLeadConversation";
import { EmptyState, ErrorState, LoadingRows } from "@/components/crm/States";

type Filter = "all" | "whatsapp" | "call" | "email" | "note" | "system";

const kindIcon: Record<ThreadKind, typeof Phone> = {
  whatsapp: MessageCircle,
  call: Phone,
  email: Mail,
  note: StickyNote,
  task: CalendarClock,
  system: Info,
};

interface Props {
  items: ThreadItem[] | undefined;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  className?: string;
  /** Show the filter chips above the thread (desktop profile). */
  showFilters?: boolean;
}

function dayKey(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date(iso));
}

/** One chronological conversation: WhatsApp, calls, email, notes and system events together. */
export function ConversationThread({ items, isLoading, error, onRetry, className, showFilters = true }: Props) {
  const { t, formatDate, lang } = useI18n();
  const { nameOf } = useTeamDirectory();
  const [filter, setFilter] = useState<Filter>("all");
  const endRef = useRef<HTMLDivElement>(null);

  const visible = useMemo(() => {
    const list = items ?? [];
    if (filter === "all") return list;
    if (filter === "note") return list.filter((i) => i.kind === "note" || i.kind === "task");
    return list.filter((i) => i.kind === filter);
  }, [items, filter]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [visible.length]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const i of items ?? []) c[i.kind] = (c[i.kind] ?? 0) + 1;
    return c;
  }, [items]);

  const today = dayKey(new Date().toISOString());
  const yesterday = dayKey(new Date(Date.now() - 86400000).toISOString());
  const dayLabel = (k: string, iso: string) =>
    k === today ? t("conv.today") : k === yesterday ? t("conv.yesterday") : formatDate(iso, { weekday: "short", day: "numeric", month: "short" });
  const time = (iso: string) => formatDate(iso, { hour: "2-digit", minute: "2-digit", hour12: false });
  const author = (i: ThreadItem) =>
    i.authorType === "AI" ? t("conv.ai") : nameOf(i.authorId) ?? (i.authorType === "System" ? t("conv.system") : undefined);

  const filters: { key: Filter; label: string; n?: number }[] = [
    { key: "all", label: t("conv.filterAll") },
    { key: "whatsapp", label: t("conv.filterWhatsapp"), n: counts.whatsapp },
    { key: "call", label: t("conv.filterCalls"), n: counts.call },
    { key: "email", label: t("conv.filterEmail"), n: counts.email },
    { key: "note", label: t("conv.filterNotes"), n: (counts.note ?? 0) + (counts.task ?? 0) },
    { key: "system", label: t("conv.filterSystem"), n: counts.system },
  ];

  let lastDay = "";
  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      {showFilters && (
        <div className="flex flex-wrap gap-1.5 px-6 pt-3" role="group" aria-label={t("conv.filterAll")}>
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
              className="inline-flex h-7 items-center gap-1.5 rounded-full border bg-card px-2.5 text-xs text-text-2 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {f.label}
              {f.n ? <span className="num">{f.n}</span> : null}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4 sm:px-6" aria-live="polite">
        {isLoading && <LoadingRows rows={4} />}
        {!!error && !isLoading && <ErrorState error={error} onRetry={onRetry} />}
        {!isLoading && !error && visible.length === 0 && (
          <EmptyState icon={MessagesSquare} title={t("conv.emptyTitle")} body={t("conv.emptyBody")} />
        )}
        {visible.map((i) => {
          const k = dayKey(i.at);
          const divider =
            k !== lastDay ? (
              <span key={`d-${k}`} className="self-center rounded-full bg-secondary px-2.5 py-0.5 text-xs text-muted-foreground">
                {dayLabel(k, i.at)}
              </span>
            ) : null;
          lastDay = k;
          const who = author(i);
          const Icon = kindIcon[i.kind];

          if (i.kind === "whatsapp") {
            const out = i.direction === "out";
            return [
              divider,
              <div
                key={i.id}
                className={cn(
                  "max-w-[85%] rounded-xl px-3 py-2 sm:max-w-[72%]",
                  out ? "self-end bg-[hsl(var(--success-bg))]" : "self-start border bg-card",
                )}
              >
                <p dir="auto" className="whitespace-pre-wrap break-words text-[15px] leading-6">{i.body}</p>
                <p className={cn("mt-1 flex gap-1.5 text-xs text-muted-foreground", out && "justify-end")}>
                  <MessageCircle className="h-3.5 w-3.5 text-whatsapp" aria-label="WhatsApp" />
                  <span className="num">{time(i.at)}</span>
                  {out && (i.meta?.sent_by_name ? <span>· {String(i.meta.sent_by_name)}</span> : i.meta?.ai ? <span>· {t("conv.ai")}</span> : null)}
                </p>
              </div>,
            ];
          }

          if (i.kind === "system") {
            return [
              divider,
              <p key={i.id} className="flex items-center gap-1.5 self-center text-center text-xs text-muted-foreground">
                <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{i.title}{i.body && i.body !== i.title ? ` · ${i.body}` : ""}</span>
                <span className="num">· {time(i.at)}</span>
              </p>,
            ];
          }

          const duration = typeof i.meta?.duration === "number" ? (i.meta.duration as number) : null;
          return [
            divider,
            <div
              key={i.id}
              className={cn(
                "flex max-w-full gap-3 rounded-xl border p-3 sm:max-w-[85%]",
                i.kind === "note" ? "border-transparent bg-secondary" : "bg-card",
                i.direction === "out" && i.kind === "email" && "self-end",
              )}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-secondary" aria-hidden="true">
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="font-semibold">{i.title ?? (i.kind === "note" ? t("conv.note") : "")}</span>
                  {duration != null && <span className="num"> · {Math.floor(duration / 60)}:{String(duration % 60).padStart(2, "0")}</span>}
                  <span className="text-xs text-muted-foreground">
                    {" "}
                    {who ? `· ${who} ` : ""}· <span className="num">{time(i.at)}</span>
                  </span>
                </p>
                {i.kind === "email" && i.meta?.from && i.direction === "in" && (
                  <p className="text-xs text-muted-foreground">{String(i.meta.from)}</p>
                )}
                {i.aiSummary && (
                  <p className="mt-1 text-sm">
                    <span className="me-1 inline-flex items-center gap-1 text-xs font-medium text-status-qualified">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("conv.aiSummary")}
                    </span>
                    {i.aiSummary}
                  </p>
                )}
                {i.body && (
                  <p dir="auto" className="mt-0.5 line-clamp-6 whitespace-pre-wrap break-words text-sm text-text-2">
                    {i.body}
                  </p>
                )}
                {i.kind === "task" && i.due && (
                  <p className={cn("mt-1 text-xs", !i.completed && new Date(i.due) < new Date() ? "text-destructive" : "text-muted-foreground")}>
                    {t("conv.due", undefined, { when: formatDate(i.due, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) })}
                  </p>
                )}
              </div>
            </div>,
          ];
        })}
        <div ref={endRef} lang={lang} />
      </div>
    </div>
  );
}
