import { describe, expect, it } from "vitest";
import { replySubject, textToEmailHtml } from "./emailBody";

describe("textToEmailHtml", () => {
  it("escapes markup and keeps line breaks", () => {
    const html = textToEmailHtml("Hi <b>Mariam</b>\nSaturday works.\n\nSara");
    expect(html).toContain("Hi &lt;b&gt;Mariam&lt;/b&gt;<br/>Saturday works.");
    expect(html).toContain('<p dir="auto" style="margin:0 0 12px">Sara</p>');
    expect(html).not.toContain("<b>");
  });
  it("appends a sanitized signature", () => {
    const html = textToEmailHtml("Hello", '<b>Sara</b><script>alert(1)</script>');
    expect(html).toContain("<b>Sara</b>");
    expect(html).not.toContain("<script>");
  });
});

describe("replySubject", () => {
  it("adds Re: once", () => {
    expect(replySubject("Offer for 2210")).toBe("Re: Offer for 2210");
    expect(replySubject("RE: Offer")).toBe("RE: Offer");
    expect(replySubject(null)).toBe("");
  });
});
