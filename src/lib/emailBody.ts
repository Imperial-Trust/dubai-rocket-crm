import { sanitizeHtml } from "@/lib/sanitizeHtml";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Plain text typed in the reply box, as email HTML: escaped, paragraphs kept, direction follows the text. */
export function textToEmailHtml(text: string, signatureHtml?: string | null): string {
  const paragraphs = text
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p dir="auto" style="margin:0 0 12px">${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`)
    .join("");
  let html = `<div style="font-family: Arial, sans-serif;">${paragraphs}</div>`;
  if (signatureHtml) {
    html += `<div style="border-top: 1px solid #e5e7eb; padding-top: 12px; margin-top: 16px; font-family: Arial, sans-serif; font-size: 13px; color: #6b7280;">${sanitizeHtml(signatureHtml)}</div>`;
  }
  return html;
}

/** "Re: subject", without stacking "Re: Re:". */
export function replySubject(subject: string | null | undefined): string {
  const s = (subject ?? "").trim();
  if (!s) return "";
  return /^re:/i.test(s) ? s : `Re: ${s}`;
}
