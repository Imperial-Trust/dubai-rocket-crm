import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";

/**
 * Pure helpers that apply Supabase Realtime row changes to lists already on screen,
 * so a screen can patch the one row that changed instead of reloading everything.
 */

export type RowChangeType = "INSERT" | "UPDATE" | "DELETE";

export interface RowChange<T> {
  type: RowChangeType;
  /** The row after the change (empty for DELETE). */
  new: Partial<T>;
  /** The row before the change. Without REPLICA IDENTITY FULL only the primary key is set. */
  old: Partial<T>;
  /**
   * True when Realtime left out column values (it drops large values once a change is
   * bigger than its payload limit). Read the row again instead of trusting `new`.
   */
  incomplete: boolean;
}

export interface ApplyOptions<T> {
  /** Keeps only rows for which this returns true (a row that stops matching is removed). */
  keep?: (row: T) => boolean;
  /** Sort order of the list. Without it, new rows are added at the end. */
  sort?: (a: T, b: T) => number;
  /** Keeps at most this many rows (after sorting). */
  limit?: number;
}

type WithId = { id: string };

/** The id a change refers to, or null if it has none. */
export function changeId<T extends WithId>(change: RowChange<T>): string | null {
  return (change.new?.id ?? change.old?.id ?? null) as string | null;
}

/**
 * Applies changes, in order, to `rows`. Inserts and updates merge into the existing row
 * (so columns the screen added itself survive) or add it; deletes remove it.
 * Incomplete changes are skipped: the caller reads those rows again.
 * Returns the same array when nothing changed, so React can skip a render.
 */
export function applyRowChanges<T extends WithId>(rows: T[], changes: RowChange<T>[], opts: ApplyOptions<T> = {}): T[] {
  if (!changes.length) return rows;
  const byId = new Map<string, T>();
  for (const r of rows) byId.set(r.id, r);
  const order: string[] = rows.map((r) => r.id);
  let changed = false;

  for (const change of changes) {
    const id = changeId(change);
    if (!id) continue;
    if (change.type === "DELETE") {
      if (byId.delete(id)) changed = true;
      continue;
    }
    if (change.incomplete) continue;
    const prev = byId.get(id);
    const next = { ...(prev ?? {}), ...change.new } as T;
    if (opts.keep && !opts.keep(next)) {
      if (byId.delete(id)) changed = true;
      continue;
    }
    if (!prev) order.push(id);
    byId.set(id, next);
    changed = true;
  }

  if (!changed) return rows;
  const seen = new Set<string>();
  let out: T[] = [];
  for (const id of order) {
    if (seen.has(id)) continue;
    seen.add(id);
    const r = byId.get(id);
    if (r) out.push(r);
  }
  if (opts.sort) out = out.sort(opts.sort);
  if (opts.limit != null && out.length > opts.limit) out = out.slice(0, opts.limit);
  return out;
}

/** Applies changes to a single row (a details screen). Returns null when it was deleted. */
export function applyRowChange<T extends WithId>(row: T | null, changes: RowChange<T>[]): T | null {
  let cur = row;
  for (const change of changes) {
    const id = changeId(change);
    if (cur && id && id !== cur.id) continue;
    if (change.type === "DELETE") {
      if (cur) cur = null;
      continue;
    }
    if (change.incomplete) continue;
    cur = { ...(cur ?? {}), ...change.new } as T;
  }
  return cur;
}

/** Applies changes to a record keyed by one column (for example interaction id). */
export function applyKeyedChanges<T extends Record<string, unknown>>(
  map: Record<string, T>,
  changes: RowChange<T>[],
  key: keyof T,
): Record<string, T> {
  let out = map;
  for (const change of changes) {
    if (change.type === "DELETE") {
      // Without REPLICA IDENTITY FULL the old row only has the primary key, so match on id.
      const oldId = change.old?.id;
      const k = (change.old?.[key] as string | undefined) ?? Object.keys(out).find((x) => out[x]?.id === oldId);
      if (k && k in out) {
        out = { ...out };
        delete out[k];
      }
      continue;
    }
    if (change.incomplete) continue;
    const k = change.new?.[key] as string | undefined;
    if (!k) continue;
    out = { ...out, [k]: { ...(out[k] ?? {}), ...change.new } as T };
  }
  return out;
}

/** Ids of changes Realtime sent without all column values (to read again). */
export function incompleteIds<T extends WithId>(changes: RowChange<T>[]): string[] {
  return [...new Set(changes.filter((c) => c.incomplete && c.type !== "DELETE").map(changeId).filter(Boolean) as string[])];
}

/**
 * A Realtime filter that matches any of `values` (`col=in.(a,b)`), or null when there
 * are none. Realtime accepts at most 100 values in one `in` filter.
 */
export function inFilter(column: string, values: string[]): string | null {
  const unique = [...new Set(values.filter(Boolean))].sort();
  if (!unique.length) return null;
  return `${column}=in.(${unique.slice(0, 100).join(",")})`;
}

/** Turns a Realtime postgres_changes payload into a RowChange. */
export function toRowChange<T>(payload: RealtimePostgresChangesPayload<Record<string, unknown>>): RowChange<T> {
  const errors = (payload as { errors?: unknown }).errors;
  return {
    type: payload.eventType,
    new: (payload.new ?? {}) as Partial<T>,
    old: (payload.old ?? {}) as Partial<T>,
    incomplete: Array.isArray(errors) ? errors.length > 0 : !!errors,
  };
}

/** Rows read again from the database, as changes that replace what is on screen. */
export function asUpdates<T>(rows: T[]): RowChange<T>[] {
  return rows.map((r) => ({ type: "UPDATE", new: r as Partial<T>, old: {}, incomplete: false }));
}

/** Sort for call attempts: newest first, then by id (the order the screens load them in). */
export function byNewestAttempt<T extends { id: string; started_at: string }>(a: T, b: T): number {
  return b.started_at.localeCompare(a.started_at) || a.id.localeCompare(b.id);
}
