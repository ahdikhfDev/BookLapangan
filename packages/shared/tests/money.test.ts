import { describe, expect, it } from "vitest";
import { computeDeposit, formatIDR, outstandingAmount, remainingAmount } from "../src/money.js";

describe("money", () => {
  it("formats integer rupiah without decimals", () => {
    expect(formatIDR(150000)).toBe("Rp150.000");
    expect(formatIDR(0)).toBe("Rp0");
    expect(formatIDR(275000)).toBe("Rp275.000");
  });

  it("rounds DP down to a Rp1.000 multiple", () => {
    expect(computeDeposit(175000, 50)).toEqual({ deposit: 87000, remaining: 88000 });
    expect(computeDeposit(199000, 50)).toEqual({ deposit: 99000, remaining: 100000 });
    expect(computeDeposit(200000, 50)).toEqual({ deposit: 100000, remaining: 100000 });
    expect(computeDeposit(150000, 30)).toEqual({ deposit: 45000, remaining: 105000 });
  });

  it("handles 0 and 100 percent", () => {
    expect(computeDeposit(150000, 0)).toEqual({ deposit: 0, remaining: 150000 });
    expect(computeDeposit(150000, 100)).toEqual({ deposit: 150000, remaining: 0 });
  });

  it("charges the whole total when the raw DP is under Rp1.000", () => {
    expect(computeDeposit(1500, 50)).toEqual({ deposit: 1500, remaining: 0 });
    expect(computeDeposit(800, 50)).toEqual({ deposit: 800, remaining: 0 });
  });

  it("never returns a negative remaining amount", () => {
    expect(remainingAmount(150000, 200000)).toBe(0);
    expect(remainingAmount(150000, 50000)).toBe(100000);
  });

  it("computes outstanding amount by lifecycle", () => {
    expect(outstandingAmount("pending_payment", 200000, 100000, 0)).toBe(100000);
    expect(outstandingAmount("confirmed", 200000, 100000, 100000)).toBe(100000);
    expect(outstandingAmount("completed", 200000, 100000, 200000)).toBe(0);
    expect(outstandingAmount("cancelled", 200000, 100000, 100000)).toBe(0);
    expect(outstandingAmount("expired", 200000, 100000, 0)).toBe(0);
    expect(outstandingAmount("no_show", 200000, 100000, 100000)).toBe(0);
  });
});
