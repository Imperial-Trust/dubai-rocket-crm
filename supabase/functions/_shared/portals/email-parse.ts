// Recognises property portal lead notification emails (Property Finder, Bayut, dubizzle)
// arriving at receive-email, and extracts the enquiry. Pure, no Deno APIs
// (tests: src/test/portalEmailParse.test.ts).
//
// IMPORTANT: no portal publishes its lead email format, and no real sample was available
// when this was written. The parser is deliberately tolerant (labelled "Name: value" lines,
// label and value on consecutive lines, HTML tables) and the tests use SYNTHETIC emails.
// Tune the labels and sender domains against real notification emails before relying on it.
//
// Sender addresses can be forged, so a recognised email only ever creates or updates a lead
// (the same thing any unknown sender's email could lead to); it never sends anything.
import type { AdapterResult, Portal } from "./types.ts";
import { cleanEmail, cleanPhone, cleanText, sha256Hex } from "./types.ts";

export interface InboundEmail {
  /** Sender address, already lower-cased, without display name. */
  from: string;
  subject: string | null;
  text: string | null;
  html: string | null;
  messageId?: string | null;
  emailId?: string | null;
}

/** Sender domains (and their subdomains) of each portal's notification emails. */
const SENDER_DOMAINS: Record<Portal, string[]> = {
  property_finder: ["propertyfinder.ae", "propertyfinder.com", "propertyfinder.net"],
  bayut: ["bayut.com"],
  dubizzle: ["dubizzle.com"],
};

const PORTAL_NAME: Record<Portal, RegExp> = {
  property_finder: /property\s?finder/i,
  bayut: /bayut|بيوت/i,
  dubizzle: /dubizzle|دوبيزل/i,
};

/** Subjects of lead notifications: new lead, enquiry, someone interested, a reply to an ad. */
const LEAD_SUBJECT = /\blead\b|enquir|inquir|interested|request|\breply\b|responded|message from|call from|whatsapp|استفسار|عميل محتمل|طلب/i;
/** Portal emails that are never leads, even if they contain a phone number. */
const NON_LEAD_SUBJECT = /invoice|receipt|payment|password|verify your|verification|expir|newsletter|report|statement|credits?\b|quota|webinar|survey|listing (is )?(live|approved|rejected)|welcome/i;

function domainOf(address: string): string {
  return address.slice(address.lastIndexOf("@") + 1).toLowerCase();
}

function matchesDomain(domain: string, base: string): boolean {
  return domain === base || domain.endsWith(`.${base}`);
}

/** The portal that sent this email, by sender domain or, failing that, subject plus body. */
export function detectPortal(from: string, subject: string | null, body: string): Portal | null {
  const domain = domainOf(from);
  for (const portal of Object.keys(SENDER_DOMAINS) as Portal[]) {
    if (SENDER_DOMAINS[portal].some((d) => matchesDomain(domain, d))) return portal;
  }
  // A notification relayed from another address (e.g. the agency's own mailbox): the subject
  // must name the portal and look like a lead, and the body must link to the portal.
  if (subject && LEAD_SUBJECT.test(subject)) {
    for (const portal of Object.keys(SENDER_DOMAINS) as Portal[]) {
      if (PORTAL_NAME[portal].test(subject) && SENDER_DOMAINS[portal].some((d) => body.toLowerCase().includes(d))) {
        return portal;
      }
    }
  }
  return null;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Plain text from an HTML email: block ends become new lines, table cells become tabs. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6]|table|section)>/gi, "\n")
    .replace(/<\/(td|th)>/gi, "\t")
    .replace(/<a\s[^>]*href="([^"]+)"[^>]*>/gi, " $1 ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/[ \u00a0]+/g, " ")
    .replace(/\t\s*\t+/g, "\t");
}

type Field = "name" | "phone" | "email" | "message" | "listingRef" | "leadId" | "listingUrl";

// Label alternatives per field, matched case-insensitively at the start of a line.
const LABELS: Record<Field, string[]> = {
  leadId: ["lead id", "lead reference", "enquiry id", "enquiry reference", "inquiry id", "lead no\\.?", "lead number"],
  listingRef: [
    "property reference",
    "listing reference",
    "property ref(?:erence)?(?: no\\.?| number)?",
    "listing ref(?: no\\.?)?",
    "reference(?: no\\.?| number)?",
    "ref(?:\\.| no\\.?)?",
    "ad id",
    "ad reference",
    "permit (?:no\\.?|number)",
    "المرجع",
    "الرقم المرجعي",
  ],
  listingUrl: ["listing link", "property link", "listing url", "property url", "ad link"],
  name: ["full name", "client name", "customer name", "contact name", "lead name", "sender name", "name", "الاسم"],
  phone: ["phone number", "mobile number", "contact number", "phone", "mobile", "telephone", "tel\\.?", "رقم الهاتف", "الهاتف", "الجوال"],
  email: ["email address", "e-mail", "email", "البريد الإلكتروني"],
  message: ["message", "enquiry", "inquiry", "comments?", "الرسالة"],
};

const FIELDS = Object.keys(LABELS) as Field[];
const labelRe = (f: Field) => new RegExp(`^(?:${LABELS[f].join("|")})\\s*(?:[:：\\t-]\\s*|$)`, "i");
const LABEL_RES = Object.fromEntries(FIELDS.map((f) => [f, labelRe(f)])) as Record<Field, RegExp>;

function fieldOfLine(line: string): Field | null {
  for (const f of FIELDS) if (LABEL_RES[f].test(line)) return f;
  return null;
}

/** "Label: value" lines, or a label alone with its value on the next line. */
function extractLabelled(lines: string[]): Partial<Record<Field, string>> {
  const out: Partial<Record<Field, string>> = {};
  for (let i = 0; i < lines.length; i++) {
    const field = fieldOfLine(lines[i]);
    if (!field || out[field]) continue;
    let value = lines[i].replace(LABEL_RES[field], "").replace(/^[:：\s-]+/, "").trim();
    let next = i + 1;
    if (!value && next < lines.length && !fieldOfLine(lines[next])) value = lines[next++].trim();
    if (field === "message") {
      // A message may run over several lines, up to the next label or blank line.
      const more: string[] = [];
      while (next < lines.length && lines[next].trim() && !fieldOfLine(lines[next]) && more.length < 30) {
        more.push(lines[next++].trim());
      }
      value = [value, ...more].filter(Boolean).join("\n");
    }
    if (value) out[field] = value;
  }
  return out;
}

const UAE_PHONE = /(?:\+|00)?971[\s-]?\(?0?\)?\d{1,2}[\s-]?\d{3}[\s-]?\d{4}|\b05\d[\s-]?\d{3}[\s-]?\d{4}\b/;
const URL_RE = /https?:\/\/[^\s"'<>]+/gi;

function subjectName(subject: string | null): string | null {
  const m = subject?.match(/\bfrom\s+(.+?)(?:\s+(?:on|for|about|regarding|via)\s+.*)?$/i);
  return m ? cleanText(m[1].replace(/["“”]/g, ""), 200) : null;
}

/**
 * null: not a portal email (receive-email carries on as before).
 * ignored: a portal email that isn't a lead (e.g. an invoice) or has no contact details.
 * lead: the enquiry, to be ingested.
 */
export async function parsePortalLeadEmail(email: InboundEmail): Promise<AdapterResult | null> {
  const body = [email.text ?? "", email.html ? htmlToText(email.html) : ""].join("\n");
  const portal = detectPortal(email.from, email.subject, body);
  if (!portal) return null;
  if (email.subject && NON_LEAD_SUBJECT.test(email.subject)) return { kind: "ignored", reason: "not_a_lead_email" };

  // Prefer the plain-text part; fall back to the HTML when the text part has no labels.
  const fromText = extractLabelled((email.text ?? "").split(/\r?\n/).map((l) => l.trim()));
  const fromHtml = email.html
    ? extractLabelled(
      // A table row "Label | Value" becomes "Label: Value".
      htmlToText(email.html).split(/\n/).map((l) => l.replace(/^\s*\t+|\t+\s*$/g, "").replace(/\s*\t+\s*/g, ": ").trim()),
    )
    : {};
  const f = { ...fromHtml, ...fromText };

  const portalDomains = SENDER_DOMAINS[portal];
  const isPortalAddress = (e: string | null) => !!e && portalDomains.some((d) => matchesDomain(domainOf(e), d));

  let phone = cleanPhone(f.phone);
  let mail = cleanEmail(f.email?.match(/[^\s<>()]+@[^\s<>()]+/)?.[0]);
  if (isPortalAddress(mail)) mail = null;
  const looksLikeLead = !!email.subject && LEAD_SUBJECT.test(email.subject);
  if (!phone && !mail && looksLikeLead) phone = cleanPhone(body.match(UAE_PHONE)?.[0]);
  if (!phone && !mail) return { kind: "ignored", reason: looksLikeLead ? "no_phone_or_email" : "not_a_lead_email" };

  const listingUrl =
    cleanText(f.listingUrl?.match(URL_RE)?.[0], 1000) ??
    cleanText(
      (body.match(URL_RE) ?? []).find(
        (u) => portalDomains.some((d) => u.toLowerCase().includes(d)) && /\/(plp|property|properties|details|ad|listing)/i.test(u),
      ),
      1000,
    );

  const leadId = cleanText(f.leadId, 200);
  const fallbackId = email.messageId || email.emailId;
  return {
    kind: "lead",
    lead: {
      portal,
      portalLeadId: leadId ??
        (fallbackId
          ? `email:${fallbackId}`.slice(0, 300)
          : `email:${(await sha256Hex(`${email.from}\n${email.subject}\n${body}`)).slice(0, 32)}`),
      name: cleanText(f.name, 200) ?? subjectName(email.subject),
      phone,
      email: mail,
      message: cleanText(f.message, 4000),
      listingRef: cleanText(f.listingRef, 200),
      listingUrl,
      channel: "email",
    },
  };
}
