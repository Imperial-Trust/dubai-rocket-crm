import { describe, expect, it } from "vitest";
import { leadSearchFilter } from "./leadSearch";

describe("leadSearchFilter", () => {
  it("ignores very short input", () => {
    expect(leadSearchFilter("a")).toBeNull();
  });
  it("searches names and emails", () => {
    expect(leadSearchFilter("Mariam")).toBe("full_name.ilike.*Mariam*,email.ilike.*Mariam*");
  });
  it("matches phone digits regardless of spacing or leading zero", () => {
    expect(leadSearchFilter("050 014 2287")).toContain("phone.ilike.*0*1*4*2*2*8*7*");
  });
  it("strips characters that would break the filter", () => {
    expect(leadSearchFilter("a,b)c")).toBe("full_name.ilike.*a b c*,email.ilike.*a b c*");
  });
});
