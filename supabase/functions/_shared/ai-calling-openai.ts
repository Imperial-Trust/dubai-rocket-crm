// Server-only helpers for AI Calling campaigns on OpenAI Realtime (SIP) + Twilio.
// AI Calling uses ONLY this path. There is no ElevenLabs fallback here.
// The Fresh Leads AI Agent (twilio-ai-call) stays on ElevenLabs and does not import this file.

export const REQUIRED_AI_CALLING_SECRETS = [
  "OPENAI_API_KEY",
  "OPENAI_PROJECT_ID", // used to build the OpenAI SIP address sip:<project>@sip.api.openai.com
  "OPENAI_WEBHOOK_SECRET", // whsec_... from the OpenAI project webhook (realtime.call.incoming)
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_PHONE_NUMBER",
] as const;

export function missingAiCallingSecrets(): string[] {
  return REQUIRED_AI_CALLING_SECRETS.filter((n) => !Deno.env.get(n));
}

function b64(buf: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Verifies OpenAI webhooks (Standard Webhooks: webhook-id / webhook-timestamp / webhook-signature). */
export async function verifyOpenAIWebhook(req: Request, body: string): Promise<boolean> {
  const secret = Deno.env.get("OPENAI_WEBHOOK_SECRET");
  const id = req.headers.get("webhook-id");
  const ts = req.headers.get("webhook-timestamp");
  const sigHeader = req.headers.get("webhook-signature");
  if (!secret || !id || !ts || !sigHeader) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const raw = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const keyBytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = b64(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`)));
  return sigHeader.split(" ").some((part) => {
    const [, sig] = part.split(",");
    return !!sig && safeEqual(sig, expected);
  });
}

/** Verifies Twilio's X-Twilio-Signature for form-encoded callbacks. */
export async function verifyTwilioSignature(req: Request, publicUrl: string, params: URLSearchParams): Promise<boolean> {
  const token = Deno.env.get("TWILIO_AUTH_TOKEN");
  const sig = req.headers.get("x-twilio-signature");
  if (!token || !sig) return false;
  const keys = [...new Set([...params.keys()])].sort();
  let data = publicUrl;
  for (const k of keys) for (const v of params.getAll(k)) data += k + v;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(token), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const expected = b64(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
  return safeEqual(sig, expected);
}

export const endCallTool = {
  type: "function",
  name: "end_call",
  description: "Hang up the phone call after saying goodbye. Call submit_call_result first.",
  parameters: { type: "object", additionalProperties: false, properties: {}, required: [] },
};
