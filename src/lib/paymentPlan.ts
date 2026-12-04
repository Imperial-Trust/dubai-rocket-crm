export interface PaymentPlan {
  booking: number;
  construction: number;
  handover: number;
  post_handover: number;
}

export const DLD_FEE_PCT = 4;

export function planTotal(p: Partial<PaymentPlan>): number {
  return (p.booking ?? 0) + (p.construction ?? 0) + (p.handover ?? 0) + (p.post_handover ?? 0);
}

/** Amounts for each part of an off-plan plan, plus the 4% DLD fee paid with the booking. */
export function schedule(price: number, p: Partial<PaymentPlan>) {
  const part = (pct = 0) => Math.round((price * pct) / 100);
  const dld = part(DLD_FEE_PCT);
  const rows = {
    booking: part(p.booking),
    dld,
    construction: part(p.construction),
    handover: part(p.handover),
    post_handover: part(p.post_handover),
  };
  return { ...rows, beforeKeys: rows.booking + rows.dld + rows.construction, total: price + dld };
}
