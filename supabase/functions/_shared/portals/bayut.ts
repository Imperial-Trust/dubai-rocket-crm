// Bayut and dubizzle (Dubizzle Group) webhook adapters.
//
// No public lead webhook or API documentation was found (December 2026). CRM vendors
// describe Bayut lead access as an API key issued by Bayut support that the CRM polls
// (e.g. https://help.leadsquared.com/integrate-bayut-with-leadsquared/), and email lead
// notifications are the common fallback. No payload shape is assumed here: both portals
// use the generic JSON format (generic.ts), which a bridge or a future Bayut/dubizzle
// webhook can be configured to send. Once a real payload is available, map it here.
import { mapGenericPayload } from "./generic.ts";
import type { AdapterResult } from "./types.ts";

export function mapBayutPayload(payload: unknown, rawBody: string): Promise<AdapterResult> {
  return mapGenericPayload("bayut", payload, rawBody);
}

export function mapDubizzlePayload(payload: unknown, rawBody: string): Promise<AdapterResult> {
  return mapGenericPayload("dubizzle", payload, rawBody);
}
