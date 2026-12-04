// Authentication for property-portal lead webhooks (receive-portal-lead).
// Pure functions, no Deno or network access, so they run under Vitest
// (src/test/portalAuth.test.ts). Every check fails closed.
//
// Each portal has one shared secret, PORTAL_<PORTAL>_SECRET. A request is accepted when
// it proves knowledge of that secret in one of two ways:
//  1. a token equal to the secret, in the `x-portal-token` header or the `token` query
//     parameter (for portals and bridges that can only be given a URL or a static header);
//  2. an HMAC-SHA256 of the raw body keyed with the secret, hex, in `x-signature`
//     (optionally prefixed "sha256="). Property Finder's Enterprise API is reported to sign
//     webhooks this way; its docs are login-gated, so confirm the header name and encoding
//     against them before relying on it.
// A signature header that is present but wrong is a rejection, even when a token matches,
// so a misconfigured signer is noticed instead of silently ignored.

import { safeEqual } from "./webhook-signatures.ts";

export const PORTALS = ["property_finder", "bayut", "dubizzle"] as const;
export type Portal = (typeof PORTALS)[number];

export function isPortal(value: unknown): value is Portal {
  return typeof value === "string" && (PORTALS as readonly string[]).includes(value);
}

/** Name of the edge function secret holding a portal's shared secret. */
export function portalSecretName(portal: Portal): string {
  return `PORTAL_${portal.toUpperCase()}_SECRET`;
}

/** Shortest secret accepted, so a weak value can't be configured by mistake. */
export const MIN_PORTAL_SECRET_LENGTH = 16;

const encoder = new TextEncoder();

async function hmacSha256Hex(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface PortalAuthInput {
  /** Value of PORTAL_<PORTAL>_SECRET; missing means the portal is not switched on. */
  secret: string | null | undefined;
  tokenHeader: string | null;
  tokenQuery: string | null;
  signatureHeader: string | null;
  rawBody: string;
}

export type PortalAuthResult =
  | { ok: true; method: "signature" | "token" }
  | { ok: false; reason: "not_configured" | "bad_signature" | "bad_token" | "missing_credentials" };

export async function verifyPortalRequest(input: PortalAuthInput): Promise<PortalAuthResult> {
  const secret = input.secret?.trim();
  if (!secret || secret.length < MIN_PORTAL_SECRET_LENGTH) return { ok: false, reason: "not_configured" };

  const signature = input.signatureHeader?.trim();
  if (signature) {
    const given = signature.toLowerCase().startsWith("sha256=") ? signature.slice(7) : signature;
    const expected = await hmacSha256Hex(secret, input.rawBody);
    return safeEqual(given.toLowerCase(), expected) ? { ok: true, method: "signature" } : { ok: false, reason: "bad_signature" };
  }

  const token = (input.tokenHeader ?? input.tokenQuery)?.trim();
  if (!token) return { ok: false, reason: "missing_credentials" };
  return safeEqual(token, secret) ? { ok: true, method: "token" } : { ok: false, reason: "bad_token" };
}
