// Routing helpers for inbound leads (Meta lead ads, WhatsApp).
// deno-lint-ignore-file no-explicit-any

const DEFAULT_APP_URL = "https://imperialtrust-crm.pages.dev";

/** Base URL of the CRM web app, from the APP_URL secret, without a trailing slash. */
export function appUrl(): string {
  const configured = Deno.env.get("APP_URL")?.trim();
  return (configured || DEFAULT_APP_URL).replace(/\/+$/, "");
}

/** Link to a lead's profile page in the CRM. */
export function leadUrl(leadId: string): string {
  return `${appUrl()}/leads/${leadId}`;
}

/**
 * Next active agent in round-robin order (oldest last assignment first), or null when there
 * are no agents or the lookup fails, in which case the lead stays unassigned (admins see it).
 * Needs a service-role client: next_round_robin_agent() is executable by service_role only.
 */
export async function nextRoundRobinAgent(supabaseAdmin: any, logTag: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.rpc("next_round_robin_agent");
  if (error) {
    console.error(`[${logTag}] Round-robin assignment failed:`, error.code ?? error.message);
    return null;
  }
  return typeof data === "string" ? data : null;
}
