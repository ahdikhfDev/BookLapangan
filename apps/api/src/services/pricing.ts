import type { DayType } from "@arenaku/shared";
import { timeToMinutes } from "@arenaku/shared";

export interface PriceRuleLike {
  id: string;
  courtId: string | null;
  dayType: string;
  startTime: string;
  endTime: string;
  pricePerHour: number;
  deletedAt: Date | null;
}

export interface PriceResult {
  price: number;
  ruleId: string | null;
  dayType: DayType;
}

function matches(rule: PriceRuleLike, courtId: string, startTime: string): boolean {
  if (rule.deletedAt) return false;
  if (rule.courtId !== null && rule.courtId !== courtId) return false;
  const start = timeToMinutes(startTime);
  return start >= timeToMinutes(rule.startTime) && start < timeToMinutes(rule.endTime);
}

/**
 * Rule priority: court + dayType, venue-wide + dayType,
 * then (holiday only) court + weekend, venue-wide + weekend, then base price.
 */
export function pickPrice(
  rules: PriceRuleLike[],
  courtId: string,
  dayType: DayType,
  startTime: string,
  basePricePerHour: number,
): PriceResult {
  const active = rules.filter((rule) => !rule.deletedAt);
  const candidates: Array<{ courtId: string | null; dayType: DayType }> = [
    { courtId, dayType },
    { courtId: null, dayType },
  ];
  if (dayType === "holiday") {
    candidates.push({ courtId, dayType: "weekend" }, { courtId: null, dayType: "weekend" });
  }

  for (const candidate of candidates) {
    const rule = active.find(
      (item) =>
        item.courtId === candidate.courtId &&
        item.dayType === candidate.dayType &&
        matches(item, courtId, startTime),
    );
    if (rule) {
      return { price: rule.pricePerHour, ruleId: rule.id, dayType: candidate.dayType };
    }
  }

  return { price: basePricePerHour, ruleId: null, dayType };
}
