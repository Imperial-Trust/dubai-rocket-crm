import { describe, expect, it } from 'vitest';
import { capStatus, queueWait } from './callMonitorQueue';
import { DEFAULT_CALLING_POLICY } from '../../../supabase/functions/_shared/calling-policy';

const policy = { ...DEFAULT_CALLING_POLICY };
const uae = { phone: '+971501234567', phone_normalized: '971501234567' };
// Wednesday 3 Dec 2025, 10:00 in Dubai (06:00 UTC)
const wedMorning = new Date('2025-12-03T06:00:00Z');

describe('queueWait', () => {
  it('lets a UAE number through inside the window', () => {
    expect(queueWait(uae, policy, [], wedMorning)).toBeNull();
  });
  it('holds a UAE number after the window, with the backend message', () => {
    const w = queueWait(uae, policy, [], new Date('2025-12-03T15:00:00Z')); // 19:00 Dubai
    expect(w?.reason).toBe('outside_hours');
    expect(w?.message).toBe('Outside calling hours for this number (Asia/Dubai Wed 19:00)');
  });
  it('uses the destination time zone: a UK number at 10:00 Dubai is 06:00 London', () => {
    expect(queueWait({ phone: '+447700900123' }, policy, [], wedMorning)?.reason).toBe('outside_hours');
  });
  it('blocks Friday prayer for UAE numbers only', () => {
    const fridayNoon = new Date('2025-12-05T08:30:00Z'); // 12:30 Dubai
    expect(queueWait(uae, policy, [], fridayNoon)?.reason).toBe('blocked_period');
    expect(queueWait({ phone: '+966501234567' }, policy, [], fridayNoon)).toBeNull(); // Riyadh 11:30, not blocked
  });
  it('honours blocked dates and weekdays', () => {
    expect(queueWait(uae, { ...policy, blocked_dates: ['2025-12-03'] }, [], wedMorning)?.reason).toBe('blocked_date');
    expect(queueWait(uae, { ...policy, allowed_weekdays: [0, 1, 2, 4] }, [], wedMorning)?.reason).toBe('weekday');
  });
  it('holds a number that hit its daily cap', () => {
    const attempts = [{ phone_normalized: '971501234567', started_at: '2025-12-03T04:00:00Z', outcome: 'no_answer' }];
    expect(queueWait(uae, policy, attempts, wedMorning)?.reason).toBe('cap_day');
  });
  it('shows nothing when the policy cannot be read', () => {
    expect(queueWait(uae, null, [], new Date('2025-12-03T15:00:00Z'))).toBeNull();
  });
});

describe('capStatus', () => {
  const at = (iso: string, outcome = 'answered') => ({ phone_normalized: '971501234567', started_at: iso, outcome });
  it('ignores attempts that never reached the number', () => {
    expect(capStatus([at('2025-12-03T04:00:00Z', 'could_not_dial')], policy, wedMorning)).toBe('ok');
  });
  it('rolling week counts the last 7 days', () => {
    const p = { ...policy, max_attempts_per_day: null };
    expect(capStatus([at('2025-11-29T06:00:00Z'), at('2025-12-01T06:00:00Z')], p, wedMorning)).toBe('cap_week');
  });
  it('calendar week starts on Monday in the default time zone', () => {
    const p = { ...policy, max_attempts_per_day: null, cap_period: 'calendar' as const };
    // Sunday 30 Nov is last week; Monday 1 Dec and Tuesday 2 Dec are this week.
    expect(capStatus([at('2025-11-30T06:00:00Z'), at('2025-12-01T06:00:00Z')], p, wedMorning)).toBe('ok');
    expect(capStatus([at('2025-12-01T06:00:00Z'), at('2025-12-02T06:00:00Z')], p, wedMorning)).toBe('cap_week');
  });
  it('no limits means ok', () => {
    expect(capStatus([at('2025-12-03T05:00:00Z')], { ...policy, max_attempts_per_day: null, max_attempts_per_week: null }, wedMorning)).toBe('ok');
  });
});
