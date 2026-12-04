import { describe, expect, it } from "vitest";
import { formatAED, getInitials } from "./format";

describe("getInitials", () => {
  it("ignores brackets and joining words", () => {
    expect(getInitials("Test Lead (Claude)")).toBe("TC");
    expect(getInitials("Omar Al Suwaidi")).toBe("OS");
    expect(getInitials("Mariam bint Khalid")).toBe("MK");
  });
  it("handles single names, emails and empty values", () => {
    expect(getInitials("Sara")).toBe("S");
    expect(getInitials("g.porcelli@example.com")).toBe("GP");
    expect(getInitials("")).toBe("?");
    expect(getInitials(undefined)).toBe("?");
  });
  it("works for Arabic names", () => {
    expect(getInitials("مريم الهاشمي")).toBe("ما");
  });
});

describe("formatAED", () => {
  it("formats whole dirhams", () => {
    expect(formatAED(1380000)).toBe("AED 1,380,000");
  });
  it("returns a dash for missing values", () => {
    expect(formatAED(null)).toBe("—");
  });
});
