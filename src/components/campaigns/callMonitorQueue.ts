import type { CallCampaign, CampaignContact } from './campaignConfig';

type QueueContact = CampaignContact & { call_priority?: number; upload_seq?: number; redial_requested?: boolean };
type QueueCampaign = CallCampaign & { retry_schedule_hours?: number[] };

// Read-only preview of the worker's current candidate batch, not a dialing decision.
export function previewCallQueue(contacts: QueueContact[], campaign: QueueCampaign, now = Date.now()) {
  const ordered = [...contacts].sort((a, b) => (a.upload_seq ?? 0) - (b.upload_seq ?? 0));
  const pending = ordered.filter(c => c.status === 'pending' && !c.do_not_contact);
  const redials = pending.filter(c => c.redial_requested);
  if (redials.length) return redials.slice(0, 5);
  const stage = contacts.some(c => (c.call_priority ?? 1) === 1 && ['pending', 'calling'].includes(c.status)) ? 1 : 2;
  const staged = pending.filter(c => (c.call_priority ?? 1) === stage);
  const fresh = staged.filter(c => c.attempts === 0);
  if (fresh.length) return fresh.slice(0, 5);
  const schedule = campaign.retry_schedule_hours?.length ? campaign.retry_schedule_hours : [campaign.retry_hours || 24];
  for (let attempt = 1; attempt < Math.max(1, campaign.max_attempts); attempt++) {
    const gap = schedule[Math.min(attempt - 1, schedule.length - 1)] || 24;
    const eligible = staged.filter(c => c.attempts === attempt && c.last_attempt_at && new Date(c.last_attempt_at).getTime() < now - gap * 3600000);
    if (eligible.length) return eligible.slice(0, 5);
  }
  return [];
}

export function isLiveInteraction(inter: { status: string; metadata?: any }) {
  const terminal = ['completed', 'failed', 'busy', 'no_answer', 'no-answer', 'canceled', 'cancelled'];
  return !terminal.includes(inter.status) && !terminal.includes(inter.metadata?.twilio_status);
}