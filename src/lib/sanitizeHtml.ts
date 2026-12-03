import DOMPurify from "dompurify";

/**
 * Cleans user-authored HTML (such as email signatures) before it is injected
 * into the page, removing scripts, event handlers and javascript: links.
 */
export function sanitizeHtml(html: string | null | undefined): string {
  return DOMPurify.sanitize(html ?? "", { USE_PROFILES: { html: true } });
}
