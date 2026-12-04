import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isPortal, portalSecretName, verifyPortalRequest } from "../../supabase/functions/_shared/portal-auth";

const secret = "test-portal-secret-0123456789";
const rawBody = JSON.stringify({ portal_lead_id: "x1", phone: "+971500000000" });
// Expected signatures come from Node's crypto, independently of the Web Crypto code under test.
const sig = createHmac("sha256", secret).update(rawBody).digest("hex");

const base = { secret, tokenHeader: null, tokenQuery: null, signatureHeader: null, rawBody };

describe("portal secrets", () => {
  it("names one secret per portal", () => {
    expect(portalSecretName("property_finder")).toBe("PORTAL_PROPERTY_FINDER_SECRET");
    expect(portalSecretName("bayut")).toBe("PORTAL_BAYUT_SECRET");
    expect(portalSecretName("dubizzle")).toBe("PORTAL_DUBIZZLE_SECRET");
  });

  it("knows only the three portals", () => {
    expect(isPortal("bayut")).toBe(true);
    expect(isPortal("Bayut")).toBe(false);
    expect(isPortal(null)).toBe(false);
  });
});

describe("verifyPortalRequest", () => {
  it("fails closed when the portal's secret is not set, or is too short", async () => {
    expect(await verifyPortalRequest({ ...base, secret: undefined, tokenHeader: "" })).toEqual({ ok: false, reason: "not_configured" });
    expect(await verifyPortalRequest({ ...base, secret: "short", tokenHeader: "short" })).toEqual({ ok: false, reason: "not_configured" });
  });

  it("accepts the secret as a header or query token", async () => {
    expect(await verifyPortalRequest({ ...base, tokenHeader: secret })).toEqual({ ok: true, method: "token" });
    expect(await verifyPortalRequest({ ...base, tokenQuery: secret })).toEqual({ ok: true, method: "token" });
  });

  it("rejects a wrong or missing token", async () => {
    expect(await verifyPortalRequest({ ...base, tokenQuery: `${secret}x` })).toMatchObject({ ok: false, reason: "bad_token" });
    expect(await verifyPortalRequest(base)).toMatchObject({ ok: false, reason: "missing_credentials" });
  });

  it("prefers the header token over the query token", async () => {
    expect(await verifyPortalRequest({ ...base, tokenHeader: "wrong-token-value", tokenQuery: secret })).toMatchObject({ ok: false });
  });

  it("accepts an HMAC-SHA256 body signature, with or without the sha256= prefix", async () => {
    expect(await verifyPortalRequest({ ...base, signatureHeader: sig })).toEqual({ ok: true, method: "signature" });
    expect(await verifyPortalRequest({ ...base, signatureHeader: `sha256=${sig.toUpperCase()}` })).toEqual({ ok: true, method: "signature" });
  });

  it("rejects a signature over a different body, even with a valid token", async () => {
    const res = await verifyPortalRequest({ ...base, rawBody: `${rawBody} `, signatureHeader: sig, tokenQuery: secret });
    expect(res).toEqual({ ok: false, reason: "bad_signature" });
  });
});
