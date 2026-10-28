import { normalizePhone } from './campaignConfig';

// Match campaign import formatting without guessing international country codes.
export function contactPhonePatch(raw: string) {
  if (!/^[+\d\s().-]+$/.test(raw.trim())) throw new Error('Enter one phone number, including its country code.');
  const normalized = normalizePhone(raw);
  if (!/^[1-9]\d{7,14}$/.test(normalized)) throw new Error('Enter a valid phone number, including its country code.');
  return { phone: `+${normalized}`, phone_normalized: normalized };
}