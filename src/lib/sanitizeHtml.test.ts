import { describe, expect, it } from "vitest";
import { sanitizeHtml } from "./sanitizeHtml";

describe("sanitizeHtml", () => {
  it("keeps ordinary signature markup", () => {
    const html = '<p><strong>Jane Doe</strong><br><a href="https://example.com">example.com</a></p>';
    expect(sanitizeHtml(html)).toBe(html);
  });
  it("removes scripts, event handlers and javascript: links", () => {
    const out = sanitizeHtml(
      '<img src="x" onerror="alert(1)"><script>alert(1)</script><a href="javascript:alert(1)">x</a>',
    );
    expect(out).not.toMatch(/onerror|<script|javascript:/i);
  });
  it("handles empty input", () => {
    expect(sanitizeHtml(null)).toBe("");
    expect(sanitizeHtml(undefined)).toBe("");
  });
});
