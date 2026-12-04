// Lead webhook for property portals (Property Finder, Bayut, dubizzle) and CRM bridges.
//
//   POST /functions/v1/receive-portal-lead?portal=property_finder|bayut|dubizzle[&format=generic]
//
// Authenticated per portal with PORTAL_<PORTAL>_SECRET (see _shared/portal-auth.ts): an
// `x-signature` HMAC-SHA256 of the body, or the secret as `x-portal-token` / `?token=`.
// The portal is switched off until its secret is set: every request gets 401.
//
// Responses: 200 when the enquiry is stored, was already stored, or is deliberately ignored
// (e.g. a lead.updated event); 401 bad credentials; 400 unknown portal or invalid JSON;
// 500 when storing failed, so the portal retries (retries never create duplicates).
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isPortalRequest } from "../_shared/guards.ts";
import { sendNewLeadTelegram } from "../_shared/lead-notify.ts";
import { nextRoundRobinAgent } from "../_shared/leads-routing.ts";
import { isPortal } from "../_shared/portal-auth.ts";
import { mapPortalPayload } from "../_shared/portals/adapters.ts";
import { ingestPortalLead, recordIgnoredDelivery } from "../_shared/portals/ingest.ts";
import { sha256Hex } from "../_shared/portals/types.ts";

const FN = "receive-portal-lead";
const MAX_BODY_BYTES = 256 * 1024;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

serve(async (req: Request) => {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  const url = new URL(req.url);
  const portal = url.searchParams.get("portal");
  if (!isPortal(portal)) return json(400, { error: "Unknown portal" });

  const rawBody = await req.text();
  if (rawBody.length > MAX_BODY_BYTES) return json(413, { error: "Payload too large" });

  const auth = await isPortalRequest(req, rawBody, portal);
  if (!auth.ok) {
    console.warn(`[${FN}] Rejected ${portal} delivery: ${auth.reason}`);
    return json(401, { error: "Unauthorized" });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json(400, { error: "Body must be JSON" });
  }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  try {
    const mapped = await mapPortalPayload(portal, payload, rawBody, url.searchParams.get("format"));
    if (mapped.kind === "ignored") {
      const id = `ignored:${(await sha256Hex(rawBody)).slice(0, 32)}`;
      const problem = !mapped.reason.startsWith("event_");
      await recordIgnoredDelivery(db, portal, id, "webhook", payload, mapped.reason, problem);
      console.log(`[${FN}] Ignored ${portal} delivery: ${mapped.reason}`);
      return json(200, { ok: true, ignored: mapped.reason });
    }

    const outcome = await ingestPortalLead(db, { lead: mapped.lead, via: "webhook", rawPayload: payload }, {
      assign: (client) => nextRoundRobinAgent(client, FN),
      notify: (client, alert) => sendNewLeadTelegram(client, alert, FN),
    });
    return json(200, { ok: true, status: outcome.status, lead_id: outcome.leadId });
  } catch (err) {
    console.error(`[${FN}] ${portal} delivery failed:`, err instanceof Error ? err.message : String(err));
    return json(500, { error: "Could not store the lead" });
  }
});
