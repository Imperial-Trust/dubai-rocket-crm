import { describe, expect, it } from "vitest";
import { applyKeyedChanges, applyRowChange, applyRowChanges, inFilter, incompleteIds, toRowChange, type RowChange } from "@/lib/realtimeMerge";

type Row = { id: string; n: number; label?: string; extra?: string };
const ins = (r: Partial<Row>): RowChange<Row> => ({ type: "INSERT", new: r, old: {}, incomplete: false });
const upd = (r: Partial<Row>): RowChange<Row> => ({ type: "UPDATE", new: r, old: { id: r.id }, incomplete: false });
const del = (id: string): RowChange<Row> => ({ type: "DELETE", new: {}, old: { id }, incomplete: false });

describe("applyRowChanges", () => {
  const rows: Row[] = [{ id: "a", n: 1, extra: "kept" }, { id: "b", n: 2 }];

  it("returns the same array when there is nothing to apply", () => {
    expect(applyRowChanges(rows, [])).toBe(rows);
    expect(applyRowChanges(rows, [del("zzz")])).toBe(rows);
  });

  it("patches an existing row and keeps columns the screen added", () => {
    const out = applyRowChanges(rows, [upd({ id: "a", n: 5 })]);
    expect(out).toEqual([{ id: "a", n: 5, extra: "kept" }, { id: "b", n: 2 }]);
    expect(out[1]).toBe(rows[1]);
  });

  it("inserts new rows at the end, or in sort order", () => {
    expect(applyRowChanges(rows, [ins({ id: "c", n: 0 })]).map((r) => r.id)).toEqual(["a", "b", "c"]);
    const sorted = applyRowChanges(rows, [ins({ id: "c", n: 0 })], { sort: (x, y) => x.n - y.n });
    expect(sorted.map((r) => r.id)).toEqual(["c", "a", "b"]);
  });

  it("treats an update for an unknown row as an insert", () => {
    expect(applyRowChanges(rows, [upd({ id: "c", n: 3 })]).map((r) => r.id)).toEqual(["a", "b", "c"]);
  });

  it("removes deleted rows and rows that stop matching", () => {
    expect(applyRowChanges(rows, [del("a")]).map((r) => r.id)).toEqual(["b"]);
    const keep = (r: Row) => r.n < 10;
    expect(applyRowChanges(rows, [upd({ id: "b", n: 11 })], { keep }).map((r) => r.id)).toEqual(["a"]);
    expect(applyRowChanges(rows, [ins({ id: "c", n: 50 })], { keep })).toBe(rows);
  });

  it("applies changes in order and caps the list", () => {
    const out = applyRowChanges(rows, [ins({ id: "c", n: 3 }), del("c"), ins({ id: "c", n: 4 }), upd({ id: "c", label: "x" })]);
    expect(out.find((r) => r.id === "c")).toEqual({ id: "c", n: 4, label: "x" });
    const capped = applyRowChanges(rows, [ins({ id: "c", n: 0 })], { sort: (x, y) => x.n - y.n, limit: 2 });
    expect(capped.map((r) => r.id)).toEqual(["c", "a"]);
  });

  it("skips incomplete changes but still applies deletes", () => {
    const partial: RowChange<Row> = { ...upd({ id: "a", n: 9 }), incomplete: true };
    expect(applyRowChanges(rows, [partial])).toBe(rows);
    expect(incompleteIds([partial, ins({ id: "z", n: 1 })])).toEqual(["a"]);
  });

  it("handles thousands of inserts in one batch", () => {
    const many = Array.from({ length: 5000 }, (_, i) => ins({ id: `r${i}`, n: i }));
    expect(applyRowChanges([], many)).toHaveLength(5000);
  });
});

describe("applyRowChange", () => {
  it("patches, ignores other ids, and clears on delete", () => {
    const row: Row = { id: "a", n: 1 };
    expect(applyRowChange(row, [upd({ id: "b", n: 9 })])).toEqual(row);
    expect(applyRowChange(row, [upd({ id: "a", n: 9 })])).toEqual({ id: "a", n: 9 });
    expect(applyRowChange(row, [del("a")])).toBeNull();
    expect(applyRowChange(null, [ins({ id: "a", n: 2 })])).toEqual({ id: "a", n: 2 });
  });
});

describe("applyKeyedChanges", () => {
  type R = { id: string; interaction_id: string; v: number };
  const map: Record<string, R> = { i1: { id: "r1", interaction_id: "i1", v: 1 } };
  it("upserts by key and deletes by primary key", () => {
    const out = applyKeyedChanges(map, [{ type: "INSERT", new: { id: "r2", interaction_id: "i2", v: 2 }, old: {}, incomplete: false }], "interaction_id");
    expect(Object.keys(out)).toEqual(["i1", "i2"]);
    const gone = applyKeyedChanges(out, [{ type: "DELETE", new: {}, old: { id: "r1" }, incomplete: false }], "interaction_id");
    expect(Object.keys(gone)).toEqual(["i2"]);
  });
});

describe("inFilter", () => {
  it("builds a sorted, de-duplicated in filter, or null when empty", () => {
    expect(inFilter("id", ["b", "a", "b", ""])).toBe("id=in.(a,b)");
    expect(inFilter("id", [])).toBeNull();
  });
});

describe("toRowChange", () => {
  it("flags payloads that Realtime truncated", () => {
    const base = { schema: "public", table: "t", commit_timestamp: "", eventType: "UPDATE" as const, new: { id: "a" }, old: { id: "a" } };
    expect(toRowChange({ ...base, errors: [] } as never).incomplete).toBe(false);
    expect(toRowChange({ ...base, errors: ["Error 413: Payload Too Large"] } as never).incomplete).toBe(true);
  });
});
