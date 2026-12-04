// Portal lead email parser tests.
//
// EVERY SAMPLE BELOW IS SYNTHETIC, written for these tests. No portal publishes its lead
// notification format and no real email was available. The samples cover the layouts such
// emails commonly use (labelled lines, label/value on separate lines, HTML tables), not the
// portals' actual templates. Replace or extend them with real (anonymised) notifications
// before relying on email intake.
import { describe, expect, it } from "vitest";
import { detectPortal, htmlToText, parsePortalLeadEmail } from "../../supabase/functions/_shared/portals/email-parse";

// SYNTHETIC Property Finder notification: plain text, "Label: value" lines.
const pfText = {
  from: "leads@propertyfinder.ae",
  subject: "New lead: Test Buyer is interested in your property",
  text: [
    "Hello Agent,",
    "",
    "You have received a new lead on Property Finder.",
    "",
    "Lead ID: PF-LEAD-0001",
    "Name: Test Buyer",
    "Phone: +971 50 000 0001",
    "Email: test.buyer@example.test",
    "Property Reference: IT-S-1001",
    "Message: Hi, is this apartment still available?",
    "I would like to view it this week.",
    "",
    "View listing: https://www.propertyfinder.ae/en/plp/buy/apartment-for-sale-dubai-0000.html",
    "Property Finder | Unsubscribe | Contact support +971 4 000 0000",
  ].join("\n"),
  html: null,
  messageId: "<synthetic-pf-1@propertyfinder.ae>",
};

// SYNTHETIC Bayut notification: HTML only, a two-column table.
const bayutHtml = {
  from: "no-reply@bayut.com",
  subject: "You have a new enquiry on Bayut",
  text: null,
  html: `<html><head><style>td{color:#333}</style></head><body>
    <p>Dear Agent,</p><p>A user has enquired about your listing.</p>
    <table>
      <tr><td><b>Name</b></td><td>Test&nbsp;Tenant</td></tr>
      <tr><td><b>Mobile</b></td><td>+971&nbsp;55&nbsp;000&nbsp;0002</td></tr>
      <tr><td><b>Email</b></td><td><a href="mailto:tenant@example.test">tenant@example.test</a></td></tr>
      <tr><td><b>Reference</b></td><td>IT-R-2002</td></tr>
      <tr><td><b>Message</b></td><td>Is the rent negotiable?</td></tr>
    </table>
    <p><a href="https://www.bayut.com/property/details-00000000.html">View property</a></p>
    <p>&copy; Bayut &amp; dubizzle Group</p></body></html>`,
  messageId: "<synthetic-bayut-1@bayut.com>",
};

// SYNTHETIC dubizzle notification: labels and values on separate lines, no email address.
const dubizzleText = {
  from: "notifications@uae.dubizzle.com",
  subject: "Someone replied to your ad on dubizzle",
  text: ["Reply to your ad", "", "Name", "Test Seeker", "Phone Number", "0500000003", "Ad ID", "DZ-3003", "Message", "Still available?"].join(
    "\n",
  ),
  html: null,
  emailId: "resend-email-id-3",
};

describe("detectPortal", () => {
  it("recognises each portal by sender domain, including subdomains", () => {
    expect(detectPortal("leads@propertyfinder.ae", null, "")).toBe("property_finder");
    expect(detectPortal("no-reply@bayut.com", null, "")).toBe("bayut");
    expect(detectPortal("notifications@uae.dubizzle.com", null, "")).toBe("dubizzle");
  });

  it("does not match look-alike domains", () => {
    expect(detectPortal("x@notbayut.com", null, "")).toBeNull();
    expect(detectPortal("x@bayut.com.evil.test", null, "")).toBeNull();
  });

  it("recognises a relayed notification by subject plus a portal link in the body", () => {
    expect(detectPortal("agent@agency.test", "Fwd: New lead from Bayut", "see https://www.bayut.com/property/x")).toBe("bayut");
    expect(detectPortal("agent@agency.test", "Fwd: New lead from Bayut", "no portal link")).toBeNull();
    expect(detectPortal("someone@example.test", "Question about Bayut", "bayut.com")).toBeNull();
  });
});

describe("htmlToText", () => {
  it("turns rows into lines, cells into tabs and decodes entities", () => {
    expect(htmlToText("<tr><td>A &amp; B</td><td>&#8220;x&#8221;</td></tr>")).toBe("A & B\t“x”\t\n");
  });
});

describe("parsePortalLeadEmail", () => {
  it("returns null for an ordinary email", async () => {
    expect(await parsePortalLeadEmail({ from: "client@example.test", subject: "Hello", text: "Phone: 0500000000", html: null })).toBeNull();
  });

  it("parses a Property Finder text notification (synthetic)", async () => {
    expect(await parsePortalLeadEmail(pfText)).toEqual({
      kind: "lead",
      lead: {
        portal: "property_finder",
        portalLeadId: "PF-LEAD-0001",
        name: "Test Buyer",
        phone: "+971 50 000 0001",
        email: "test.buyer@example.test",
        message: "Hi, is this apartment still available?\nI would like to view it this week.",
        listingRef: "IT-S-1001",
        listingUrl: "https://www.propertyfinder.ae/en/plp/buy/apartment-for-sale-dubai-0000.html",
        channel: "email",
      },
    });
  });

  it("parses a Bayut HTML table notification (synthetic)", async () => {
    expect(await parsePortalLeadEmail(bayutHtml)).toEqual({
      kind: "lead",
      lead: {
        portal: "bayut",
        portalLeadId: "email:<synthetic-bayut-1@bayut.com>",
        name: "Test Tenant",
        phone: "+971 55 000 0002",
        email: "tenant@example.test",
        message: "Is the rent negotiable?",
        listingRef: "IT-R-2002",
        listingUrl: "https://www.bayut.com/property/details-00000000.html",
        channel: "email",
      },
    });
  });

  it("parses a dubizzle notification with labels on their own lines (synthetic)", async () => {
    expect(await parsePortalLeadEmail(dubizzleText)).toMatchObject({
      kind: "lead",
      lead: { portal: "dubizzle", portalLeadId: "email:resend-email-id-3", name: "Test Seeker", phone: "0500000003", listingRef: "DZ-3003", message: "Still available?" },
    });
  });

  it("falls back to a UAE number in the body and the name in the subject", async () => {
    const res = await parsePortalLeadEmail({
      from: "leads@propertyfinder.ae",
      subject: "New enquiry from Test Caller on Property Finder",
      text: "Test Caller wants a call back on +971-50-000-0004 about your listing.",
      html: null,
    });
    expect(res).toMatchObject({ kind: "lead", lead: { name: "Test Caller", phone: "+971-50-000-0004", email: null } });
  });

  it("ignores portal emails that are not leads, even with phone numbers in them", async () => {
    expect(await parsePortalLeadEmail({ from: "billing@bayut.com", subject: "Your invoice for November", text: "Phone: +971 4 000 0000", html: null })).toEqual({
      kind: "ignored",
      reason: "not_a_lead_email",
    });
    expect(await parsePortalLeadEmail({ from: "news@propertyfinder.ae", subject: "Market insights", text: "Call us on 0500000000", html: null })).toEqual({
      kind: "ignored",
      reason: "not_a_lead_email",
    });
  });

  it("never takes the portal's own address as the customer's email", async () => {
    const res = await parsePortalLeadEmail({ from: "leads@bayut.com", subject: "New lead", text: "Email: support@bayut.com", html: null });
    expect(res).toEqual({ kind: "ignored", reason: "no_phone_or_email" });
  });
});
