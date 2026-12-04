// Picks the webhook adapter for a portal. `?format=generic` forces the generic JSON
// adapter (for a CRM bridge posting on a portal's behalf).
import { mapBayutPayload, mapDubizzlePayload } from "./bayut.ts";
import { mapGenericPayload } from "./generic.ts";
import { mapPropertyFinderPayload } from "./property-finder.ts";
import type { AdapterResult, Portal } from "./types.ts";

export function mapPortalPayload(
  portal: Portal,
  payload: unknown,
  rawBody: string,
  format: string | null = null,
): Promise<AdapterResult> {
  if (format === "generic") return mapGenericPayload(portal, payload, rawBody);
  switch (portal) {
    case "property_finder":
      return mapPropertyFinderPayload(payload, rawBody);
    case "bayut":
      return mapBayutPayload(payload, rawBody);
    case "dubizzle":
      return mapDubizzlePayload(payload, rawBody);
  }
}
