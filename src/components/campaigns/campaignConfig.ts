export type CampaignPurpose = 'find_property' | 'get_listing' | 'offplan_inquiry' | 'other';
export type CampaignStatus = 'draft' | 'running' | 'paused' | 'completed';

export interface CallCampaign {
  id: string;
  name: string;
  purpose: CampaignPurpose;
  purpose_custom: string | null;
  brief: Record<string, string>;
  status: CampaignStatus;
  concurrency: number;
  wait_seconds: number;
  wrapup_seconds: number;
  max_attempts: number;
  retry_hours: number;
  created_at: string;
  created_by: string;
  ai_provider?: string;
  ai_model?: string | null;
  ai_voice?: string | null;
  ai_voice_id?: string | null;
  speaking_style?: string;
}

export interface CampaignContact {
  id: string;
  campaign_id: string;
  full_name: string | null;
  phone: string;
  phone_normalized: string;
  property: Record<string, string>;
  extra: Record<string, string>;
  status: string;
  result: string | null;
  attempts: number;
  last_attempt_at: string | null;
  last_outcome: string | null;
  notes: string | null;
  lead_id: string | null;
  do_not_contact: boolean;
}

export const PURPOSES: { value: CampaignPurpose; label: string; description: string }[] = [
  { value: 'find_property', label: 'Find a Property', description: 'We are looking for a particular property or unit for a buyer.' },
  { value: 'get_listing', label: 'Get a Listing', description: 'See whether owners want to sell or list with Imperial Trust.' },
  { value: 'offplan_inquiry', label: 'Off-Plan Inquiry', description: 'Follow up on people who asked about an off-plan project.' },
  { value: 'other', label: 'Other', description: 'Write your own purpose.' },
];

export const purposeLabel = (p: string, custom?: string | null) =>
  p === 'other' ? custom || 'Other' : PURPOSES.find((x) => x.value === p)?.label ?? p;

type Field = { key: string; label: string; placeholder?: string; long?: boolean };

const common: Field[] = [
  { key: 'objective', label: 'What are we looking for?', placeholder: 'e.g. A five-bedroom corner townhouse for a buyer', long: true },
  { key: 'price_guidance', label: 'Price guidance (what similar homes sell for)', placeholder: 'e.g. Recent 5BR sales AED 3.6M–3.9M (DXBinteract, Sep 2026). Leave empty if unsure — Adam will not give a number.', long: true },
  { key: 'instructions', label: 'Additional instructions for Adam', placeholder: 'Anything Adam should know or avoid', long: true },
];

export const BRIEF_FIELDS: Record<CampaignPurpose, Field[]> = {
  find_property: [
    { key: 'community', label: 'Community / Project', placeholder: 'DAMAC Lagoons' },
    { key: 'property_type', label: 'Property Type', placeholder: 'Townhouse' },
    { key: 'bedrooms', label: 'Bedrooms', placeholder: '5' },
    { key: 'unit_layout', label: 'Unit Type / Layout', placeholder: 'e.g. Type A' },
    { key: 'requirements', label: 'Specific Requirements', placeholder: 'Corner unit' },
    { key: 'budget', label: 'Budget / Target Price', placeholder: 'Optional' },
    ...common,
  ],
  get_listing: [
    { key: 'community', label: 'Community / Project', placeholder: 'e.g. Dubai Hills' },
    { key: 'property_type', label: 'Property Type', placeholder: 'Optional' },
    ...common,
  ],
  offplan_inquiry: [
    { key: 'project', label: 'Project', placeholder: 'e.g. Emaar Beachfront' },
    { key: 'developer', label: 'Developer', placeholder: 'Optional' },
    { key: 'ad_source', label: 'Where did the inquiry come from?', placeholder: 'Instagram, Meta Ads, website…' },
    { key: 'budget', label: 'Price range', placeholder: 'Optional' },
    ...common,
  ],
  other: [{ key: 'community', label: 'Community / Project', placeholder: 'Optional' }, ...common],
};

export const STATUS_STYLE: Record<CampaignStatus, string> = {
  draft: 'bg-muted text-muted-foreground',
  running: 'bg-primary/15 text-primary',
  paused: 'bg-accent/20 text-accent-foreground',
  completed: 'bg-secondary text-secondary-foreground',
};

export const CONTACT_STATUS: Record<string, string> = {
  pending: 'Waiting',
  calling: 'On a call',
  called: 'Spoke',
  unreachable: 'No answer (gave up)',
  do_not_call: 'Do not call',
  skipped: 'Skipped',
  skipped_country: 'Country not allowed',
  held_duplicate: 'Already spoke — needs approval',
};

export const RESULTS = [
  { value: 'interested', label: 'Interested' },
  { value: 'not_interested', label: 'Not interested' },
  { value: 'follow_up', label: 'Follow up' },
  { value: 'sold', label: 'Already sold' },
  { value: 'wrong_number', label: 'Wrong number' },
];

// Only fixes clear UAE formats; any other international number is kept digit-for-digit.
export const normalizePhone = (raw: string) => {
  let d = String(raw ?? '').replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = '+' + d.slice(2);
  d = d.replace(/\+/g, '');
  if (d.startsWith('05') && d.length === 10) d = '971' + d.slice(1);
  else if (d.startsWith('5') && d.length === 9) d = '971' + d;
  else if (d.startsWith('9710') && d.length === 13) d = '971' + d.slice(4); // +971 050… → +971 50…
  return d;
};
