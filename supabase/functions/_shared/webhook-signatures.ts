// Pure signature checks for inbound webhooks. No Deno or network access here,
// so these run unchanged under the Vitest suite (src/test/webhookSignatures.test.ts).
// Every check fails closed: a missing secret or header is a rejection.

const encoder = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function toBase64(buf: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function hmac(keyBytes: BufferSource, data: string, hash: "SHA-1" | "SHA-256"): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", key, encoder.encode(data));
}

/**
 * Meta (Facebook lead ads, WhatsApp Cloud API): `X-Hub-Signature-256: sha256=<hex>`,
 * an HMAC-SHA256 of the raw request body keyed with the Meta app secret.
 */
export async function verifyMetaSignature(
  appSecret: string | null | undefined,
  signatureHeader: string | null,
  rawBody: string,
): Promise<boolean> {
  if (!appSecret || !signatureHeader?.startsWith("sha256=")) return false;
  const expected = toHex(await hmac(encoder.encode(appSecret), rawBody, "SHA-256"));
  return safeEqual(signatureHeader.slice(7).toLowerCase(), expected);
}

/**
 * ElevenLabs post-call webhooks: `ElevenLabs-Signature: t=<unix>,v0=<hex>`,
 * an HMAC-SHA256 of `<t>.<rawBody>` keyed with the webhook secret.
 */
export async function verifyElevenLabsSignature(
  secret: string | null | undefined,
  signatureHeader: string | null,
  rawBody: string,
  nowSeconds: number = Date.now() / 1000,
  toleranceSeconds = 30 * 60,
): Promise<boolean> {
  if (!secret || !signatureHeader) return false;
  const parts = Object.fromEntries(
    signatureHeader.split(",").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    }),
  );
  const ts = parts["t"];
  const sig = parts["v0"];
  if (!ts || !sig || !Number.isFinite(Number(ts))) return false;
  if (Math.abs(nowSeconds - Number(ts)) > toleranceSeconds) return false;
  const expected = toHex(await hmac(encoder.encode(secret), `${ts}.${rawBody}`, "SHA-256"));
  return safeEqual(sig.toLowerCase(), expected);
}

/**
 * Svix / Standard Webhooks (used by Resend): headers `svix-id`, `svix-timestamp`,
 * `svix-signature` ("v1,<base64> v1,<base64>"), an HMAC-SHA256 of
 * `<id>.<timestamp>.<rawBody>` keyed with the base64 part of the `whsec_` secret.
 * Several secrets may be passed; any one matching is accepted.
 */
export async function verifySvixSignature(
  secrets: Array<string | null | undefined>,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  rawBody: string,
  nowSeconds: number = Date.now() / 1000,
  toleranceSeconds = 5 * 60,
): Promise<boolean> {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return false;
  if (!Number.isFinite(Number(timestamp))) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > toleranceSeconds) return false;
  const candidates = signature
    .split(" ")
    .map((part) => part.split(",")[1])
    .filter((s): s is string => !!s);
  for (const secret of secrets) {
    if (!secret) continue;
    let keyBytes: BufferSource;
    try {
      const raw = secret.startsWith("whsec_") ? secret.slice(6) : secret;
      keyBytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
    } catch {
      continue;
    }
    const expected = toBase64(await hmac(keyBytes, `${id}.${timestamp}.${rawBody}`, "SHA-256"));
    if (candidates.some((c) => safeEqual(c, expected))) return true;
  }
  return false;
}

/**
 * Twilio form-encoded callbacks: `X-Twilio-Signature` is a base64 HMAC-SHA1 of the
 * full public URL followed by every POST parameter (sorted by name) as name+value.
 */
export async function verifyTwilioFormSignature(
  authToken: string | null | undefined,
  signatureHeader: string | null,
  publicUrl: string,
  params: URLSearchParams,
): Promise<boolean> {
  if (!authToken || !signatureHeader) return false;
  const keys = [...new Set([...params.keys()])].sort();
  let data = publicUrl;
  for (const k of keys) for (const v of params.getAll(k)) data += k + v;
  const expected = toBase64(await hmac(encoder.encode(authToken), data, "SHA-1"));
  return safeEqual(signatureHeader, expected);
}
