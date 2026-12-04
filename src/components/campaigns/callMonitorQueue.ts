import type { CallCampaign, CampaignContact } from './campaignConfig';
import {
  callingWindow,
  capMessage,
  localClock,
  normalizePolicy,
  windowMessage,
  type CallingPolicy,
} from '../../../supabase/functions/_shared/calling-policy';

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
// ---------- Calling policy in the preview ----------
// The worker skips a candidate when the calling window or the per-number caps stop it. The window
// logic is imported from the edge functions' own helper so the preview cannot drift from it; the
// caps mirror calling_number_status() in 20261204150000_calling_policy.sql.


export interface AttemptForCaps {
  phone_normalized: string;
  started_at: string;
  outcome?: string | null;
}

/** Attempts that never reached the number do not count against the caps (same list as the SQL). */
const NOT_COUNTED = new Set(['skipped_country', 'could_not_dial', 'failed_to_start']);

function isoWeekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7; // Monday start
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

/** 'ok' | 'cap_day' | 'cap_week' for one number, from the attempts the viewer can see. */
export function capStatus(attempts: AttemptForCaps[], policy: CallingPolicy, now: Date = new Date()): 'ok' | 'cap_day' | 'cap_week' {
  const dayCap = policy.max_attempts_per_day;
  const weekCap = policy.max_attempts_per_week;
  if (dayCap == null && weekCap == null) return 'ok';
  const counted = attempts.filter((a) => !NOT_COUNTED.has(a.outcome ?? ''));
  let day = 0;
  let week = 0;
  if (policy.cap_period === 'calendar') {
    const tz = policy.default_time_zone || 'Asia/Dubai';
    const today = localClock(now, tz).date;
    const weekStart = isoWeekStart(today);
    for (const a of counted) {
      const d = localClock(new Date(a.started_at), tz).date;
      if (d === today) day++;
      if (d >= weekStart && d <= today) week++;
    }
  } else {
    const t = now.getTime();
    for (const a of counted) {
      const at = new Date(a.started_at).getTime();
      if (at >= t - 24 * 3600_000) day++;
      if (at >= t - 7 * 24 * 3600_000) week++;
    }
  }
  if (dayCap != null && day >= dayCap) return 'cap_day';
  if (weekCap != null && week >= weekCap) return 'cap_week';
  return 'ok';
}

export type QueueWait = { reason: 'outside_hours' | 'weekday' | 'blocked_period' | 'blocked_date' | 'cap_day' | 'cap_week'; message: string };

/**
 * Why a previewed contact would be skipped right now, or null when it can be dialled.
 * Read-only: it never changes the queue order or triggers a call. Staff test numbers, which the
 * worker lets through, cannot be recognised here (their list is an edge function secret).
 */
export function queueWait(
  contact: { phone: string; phone_normalized?: string },
  policyRow: Partial<CallingPolicy> | null | undefined,
  attempts: AttemptForCaps[],
  now: Date = new Date(),
): QueueWait | null {
  if (!policyRow) return null;
  const policy = normalizePolicy(policyRow);
  const win = callingWindow(contact.phone, policy, now);
  if (!win.allowed) return { reason: (win as Extract<typeof win, { allowed: false }>).reason, message: windowMessage(win) };
  const phone = contact.phone_normalized ?? contact.phone.replace(/\D/g, '');
  const cap = capStatus(attempts.filter((a) => a.phone_normalized === phone), policy, now);
  if (cap !== 'ok') return { reason: cap, message: capMessage(cap, policy) };
  return null;
}
