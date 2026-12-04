// What a new-lead alert carries. Kept apart from lead-notify.ts (which uses Deno APIs)
// so pure modules and their Vitest tests can use the type.
export interface LeadAlert {
  id: string;
  full_name: string;
  phone: string;
  source: string;
  source_campaign?: string | null;
  assigned_to?: string | null;
  /** First line of the alert. Defaults to "New Lead Received". */
  heading?: string;
}
