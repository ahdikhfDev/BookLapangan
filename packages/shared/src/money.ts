const idrFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 0,
});

/** Format an integer rupiah amount: 150000 -> "Rp150.000". */
export function formatIDR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return "Rp0";
  return `Rp${idrFormatter.format(Math.round(amount))}`;
}

/** Alias used by some UI surfaces. */
export const money = formatIDR;

export interface DepositBreakdown {
  deposit: number;
  remaining: number;
}

/**
 * DP = floor(total * percent / 100), then floor to a Rp1.000 multiple.
 * If the raw value is under Rp1.000 (or percent is 100 with a small total),
 * the whole total is charged. Percent 0 means no online payment.
 */
export function computeDeposit(totalPrice: number, depositPercent: number): DepositBreakdown {
  const total = Math.max(0, Math.round(totalPrice));
  const percent = Math.min(100, Math.max(0, Math.round(depositPercent)));
  if (percent <= 0) return { deposit: 0, remaining: total };
  if (percent >= 100) return { deposit: total, remaining: 0 };

  const raw = Math.floor((total * percent) / 100);
  const deposit = raw < 1000 ? total : Math.floor(raw / 1000) * 1000;
  return { deposit, remaining: total - deposit };
}

export function remainingAmount(totalPrice: number, paidAmount: number): number {
  return Math.max(0, totalPrice - paidAmount);
}

/** Outstanding amount depends on lifecycle: an expired/cancelled booking owes nothing. */
export function outstandingAmount(
  status: string,
  totalPrice: number,
  depositAmount: number,
  paidAmount: number,
): number {
  if (["cancelled", "expired", "no_show"].includes(status)) return 0;
  if (status === "pending_payment") {
    return Math.max(0, totalPrice - depositAmount);
  }
  return Math.max(0, totalPrice - paidAmount);
}
