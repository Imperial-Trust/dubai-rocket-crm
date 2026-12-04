// Request guards for edge functions. Every function runs with verify_jwt = false,
// so each one must authenticate its caller itself with one of these.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireUser } from "./auth.ts";
import {
  verifyElevenLabsSignature,
  verifyMetaSignature,
  verifySvixSignature,
  verifyTwilioFormSignature,
} from "./webhook-signatures.ts";
import { type Portal, type PortalAuthResult, portalSecretName, verifyPortalRequest } from "./portal-auth.ts";

/** The URL Twilio was given for this function, including any query string. */
export function functionPublicUrl(req: Request, name: string): string {
  return `${Deno.env.get("SUPABASE_URL")}/functions/v1/${name}${new URL(req.url).search}`;
}

/** Twilio form callback, signed with TWILIO_AUTH_TOKEN. */
export function isTwilioRequest(req: Request, functionName: string, params: URLSearchParams): Promise<boolean> {
  return verifyTwilioFormSignature(
    Deno.env.get("TWILIO_AUTH_TOKEN"),
    req.headers.get("x-twilio-signature"),
    functionPublicUrl(req, functionName),
    params,
  );
}

/** ElevenLabs post-call webhook, signed with ELEVENLABS_WEBHOOK_SECRET. */
export function isElevenLabsRequest(req: Request, rawBody: string): Promise<boolean> {
  return verifyElevenLabsSignature(
    Deno.env.get("ELEVENLABS_WEBHOOK_SECRET"),
    req.headers.get("elevenlabs-signature"),
    rawBody,
  );
}

/**
 * Meta webhook (lead ads, WhatsApp), signed with the Meta app secret.
 * `secretNames` lists the env vars to try, so WhatsApp and lead ads can use different Meta apps.
 */
export async function isMetaRequest(req: Request, rawBody: string, secretNames: string[]): Promise<boolean> {
  const header = req.headers.get("x-hub-signature-256");
  for (const name of secretNames) {
    if (await verifyMetaSignature(Deno.env.get(name), header, rawBody)) return true;
  }
  return false;
}

/** Resend (Svix) webhook. `secretNames` lists the env vars holding accepted signing secrets. */
export function isResendRequest(req: Request, rawBody: string, secretNames: string[]): Promise<boolean> {
  return verifySvixSignature(
    secretNames.map((n) => Deno.env.get(n)),
    {
      id: req.headers.get("svix-id"),
      timestamp: req.headers.get("svix-timestamp"),
      signature: req.headers.get("svix-signature"),
    },
    rawBody,
  );
}

/**
 * Property portal lead webhook (receive-portal-lead), authenticated with the portal's shared
 * secret PORTAL_<PORTAL>_SECRET: an `x-signature` HMAC-SHA256 of the body, or the secret itself
 * as an `x-portal-token` header or `token` query parameter. See _shared/portal-auth.ts.
 */
export function isPortalRequest(req: Request, rawBody: string, portal: Portal): Promise<PortalAuthResult> {
  return verifyPortalRequest({
    secret: Deno.env.get(portalSecretName(portal)),
    tokenHeader: req.headers.get("x-portal-token"),
    tokenQuery: new URL(req.url).searchParams.get("token"),
    signatureHeader: req.headers.get("x-signature"),
    rawBody,
  });
}

/**
 * Guard for scheduled jobs. Accepts, in order:
 *  - the scheduler: an `x-cron-secret` header matching the vault secret named `cronSecretName`
 *    (checked by the verify_cron_secret SQL function);
 *  - an internal server-to-server call bearing the service-role key;
 *  - a signed-in CRM user (so the app can nudge a job after queueing work).
 * Returns null when allowed, otherwise the 401 response to send back.
 */
export async function requireCronOrUser(
  req: Request,
  corsHeaders: Record<string, string>,
  cronSecretName: string,
): Promise<Response | null> {
  const cronSecret = req.headers.get("x-cron-secret");
  if (cronSecret) {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: ok } = await admin.rpc("verify_cron_secret", { _name: cronSecretName, _secret: cronSecret });
    if (ok === true) return null;
  }
  const auth = await requireUser(req, corsHeaders, { allowService: true });
  return auth.ok ? null : auth.response;
}
