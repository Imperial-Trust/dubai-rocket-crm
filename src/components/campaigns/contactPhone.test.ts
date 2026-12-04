import { describe, expect, it } from 'vitest';
import { contactPhonePatch } from './contactPhone';

describe('manual campaign phone editing', () => {
  it('normalizes UAE local numbers', () => {
    expect(contactPhonePatch('050 000 0001')).toEqual({ phone: '+971500000001', phone_normalized: '971500000001' });
    expect(contactPhonePatch('+971 050 000 0001').phone_normalized).toBe('971500000001');
  });
  it('preserves international numbers', () => {
    expect(contactPhonePatch('+44 7700 900123').phone).toBe('+447700900123');
  });
  it('changes only phone fields, not queue, attempts or opt-outs', () => {
    expect(Object.keys(contactPhonePatch('+971500000001')).sort()).toEqual(['phone', 'phone_normalized']);
  });
  it('rejects empty, malformed and multiple numbers', () => {
    for (const raw of ['', 'hello', '123', '+971500000001, +971500000002']) expect(() => contactPhonePatch(raw)).toThrow();
  });
});