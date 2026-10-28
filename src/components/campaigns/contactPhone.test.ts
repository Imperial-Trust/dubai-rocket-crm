import { describe, expect, it } from 'vitest';
import { contactPhonePatch } from './contactPhone';

describe('manual campaign phone editing', () => {
  it('normalizes UAE local numbers', () => {
    expect(contactPhonePatch('058 588 9987')).toEqual({ phone: '+971585889987', phone_normalized: '971585889987' });
    expect(contactPhonePatch('+971 058 588 9987').phone_normalized).toBe('971585889987');
  });
  it('preserves international numbers', () => {
    expect(contactPhonePatch('+44 7700 900123').phone).toBe('+447700900123');
  });
  it('changes only phone fields, not queue, attempts or opt-outs', () => {
    expect(Object.keys(contactPhonePatch('+971585889987')).sort()).toEqual(['phone', 'phone_normalized']);
  });
  it('rejects empty, malformed and multiple numbers', () => {
    for (const raw of ['', 'hello', '123', '+971585889987, +971585878897']) expect(() => contactPhonePatch(raw)).toThrow();
  });
});