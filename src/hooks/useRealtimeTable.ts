import { useEffect, useRef } from "react";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { toRowChange, type RowChange } from "@/lib/realtimeMerge";

export interface UseRealtimeTableOptions<T> {
  /** Table in the public schema. It must be in the supabase_realtime publication. */
  table: string;
  /** Realtime filter such as `campaign_id=eq.<id>` (no filter: every row this user may read). */
  filter?: string | null;
  /** Only listen to one kind of change. Default: all. */
  event?: "*" | "INSERT" | "UPDATE" | "DELETE";
  /** Subscribes only while true. A null filter also counts as "not ready" when `requireFilter` is set. */
  enabled?: boolean;
  /** Don't subscribe until `filter` is set (so a missing id never subscribes to the whole table). */
  requireFilter?: boolean;
  /** Changes that arrived together (within `batchMs`), in order. */
  onChanges?: (changes: RowChange<T>[]) => void;
  onInsert?: (row: Partial<T>, change: RowChange<T>) => void;
  onUpdate?: (row: Partial<T>, change: RowChange<T>) => void;
  onDelete?: (old: Partial<T>, change: RowChange<T>) => void;
  /**
   * Called when the subscription comes back after an error or a lost connection:
   * changes in between were missed, so the screen should read its data again.
   */
  onResync?: () => void;
  /** Collects changes for this long before delivering them, so bulk imports render once. */
  batchMs?: number;
}

let seq = 0;

/**
 * Subscribes to Postgres changes on one table (row-level security applies) and hands the
 * changed rows to the screen. Unsubscribes on unmount or when the table/filter changes.
 * Realtime can drop events, so pair it with a slow safety refresh (useVisibleInterval).
 */
export function useRealtimeTable<T = Record<string, unknown>>(opts: UseRealtimeTableOptions<T>) {
  const { table, filter, event = "*", enabled = true, requireFilter = false, batchMs = 150 } = opts;
  const handlers = useRef(opts);
  useEffect(() => {
    handlers.current = opts;
  });

  const active = enabled && (!requireFilter || !!filter);

  useEffect(() => {
    if (!active) return;
    let buffer: RowChange<T>[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      timer = undefined;
      const batch = buffer;
      buffer = [];
      if (!batch.length) return;
      const h = handlers.current;
      h.onChanges?.(batch);
      for (const c of batch) {
        if (c.type === "INSERT") h.onInsert?.(c.new, c);
        else if (c.type === "UPDATE") h.onUpdate?.(c.new, c);
        else h.onDelete?.(c.old, c);
      }
    };

    // Channel topics must be unique: supabase.channel() returns an existing channel with the same name.
    const name = `rt-${table}-${++seq}`;
    let subscribedOnce = false;
    let lost = false;
    const push = (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
      buffer.push(toRowChange<T>(payload));
      if (timer === undefined) timer = setTimeout(flush, batchMs);
    };
    let channel = supabase.channel(name).on(
      "postgres_changes",
      { event: event as "*", schema: "public", table, ...(filter ? { filter } : {}) },
      push,
    );
    // Realtime can't filter deletes (the old row only carries the primary key), so a filtered
    // subscription would never hear about them. Listen to all deletes: they only carry ids,
    // and removing an id the screen doesn't show changes nothing.
    if (filter && (event === "*" || event === "DELETE")) {
      channel = channel.on("postgres_changes", { event: "DELETE", schema: "public", table }, push);
    }
    channel.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          if (subscribedOnce && lost) handlers.current.onResync?.();
          subscribedOnce = true;
          lost = false;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          lost = true;
        }
      });

    return () => {
      if (timer !== undefined) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [active, table, filter, event, batchMs]);
}
