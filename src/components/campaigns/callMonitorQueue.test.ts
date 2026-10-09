import { describe, expect, it } from 'vitest';
import { previewCallQueue, isLiveInteraction } from './callMonitorQueue';
import type { CallCampaign, CampaignContact } from './campaignConfig';

const campaign = { max_attempts: 3, retry_hours: 24, retry_schedule_hours: [24, 48] } as unknown as CallCampaign;
const contact = (id: string, overrides = {}) => ({ id, status: 'pending', attempts: 0, do_not_contact: false, call_priority: 1, upload_seq: Number(id), ...overrides }) as unknown as CampaignContact;
const now = Date.parse('2026-10-09T12:00:00Z');

describe('call monitor queue preview', () => {
  it('shows fresh contacts in upload order before retries', () => {
    const list = [contact('3'), contact('1', { attempts: 1, last_attempt_at: '2026-10-07T00:00:00Z' }), contact('2')];
    expect(previewCallQueue(list, campaign, now).map(c => c.id)).toEqual(['2', '3']);
  });
  it('prioritizes only manual redials when present', () => {
    expect(previewCallQueue([contact('1'), contact('2', { redial_requested: true })], campaign, now).map(c => c.id)).toEqual(['2']);
  });
  it('holds fallback while primary contacts remain', () => {
    expect(previewCallQueue([contact('1', { attempts: 1, last_attempt_at: '2026-10-09T10:00:00Z' }), contact('2', { call_priority: 2 })], campaign, now)).toEqual([]);
  });
  it('respects 24 and 48 hour retry gaps and excludes opt-outs', () => {
    const list = [contact('1', { attempts: 1, last_attempt_at: '2026-10-08T11:00:00Z' }), contact('2', { attempts: 2, last_attempt_at: '2026-10-08T00:00:00Z' }), contact('3', { do_not_contact: true })];
    expect(previewCallQueue(list, campaign, now).map(c => c.id)).toEqual(['1']);
    expect(previewCallQueue([list[1]], campaign, now)).toEqual([]);
  });
  it('does not show terminal provider statuses as live', () => {
    expect(isLiveInteraction({ status: 'in_progress', metadata: { twilio_status: 'completed' } })).toBe(false);
    expect(isLiveInteraction({ status: 'completed' })).toBe(false);
    expect(isLiveInteraction({ status: 'in_progress', metadata: { twilio_status: 'ringing' } })).toBe(true);
  });
});