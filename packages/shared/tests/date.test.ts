import { describe, expect, it } from "vitest";
import {
  addDaysISO,
  dayTypeForDate,
  formatDateID,
  formatDateLongID,
  formatTimeRangeID,
  formatWeekdayID,
  isPastSlot,
  listDatesISO,
  timeRangesOverlap,
  venueDateISO,
  venueDateTime,
} from "../src/date.js";

const TZ = "Asia/Jakarta";

describe("venue date helpers", () => {
  it("formats date-only and ISO datetime values consistently", () => {
    expect(formatDateID("2026-12-10")).toBe("10 Des 2026");
    expect(formatDateID("2026-12-10T12:00:00.000Z", TZ)).toBe("10 Des 2026");
    expect(formatDateLongID("2026-12-10")).toContain("10 Desember 2026");
    expect(formatWeekdayID("2026-12-10")).toMatch(/Kam/);
  });

  it("formats time ranges in venue time", () => {
    const start = new Date("2026-12-10T12:00:00.000Z");
    const end = new Date("2026-12-10T13:00:00.000Z");
    expect(formatTimeRangeID(start, end, TZ)).toBe("19.00–20.00");
  });

  it("converts a venue date/time to UTC", () => {
    const start = venueDateTime("2026-12-10", "19:00", TZ);
    expect(start.toISOString()).toBe("2026-12-10T12:00:00.000Z");
    expect(venueDateISO(start, TZ)).toBe("2026-12-10");
  });

  it("adds day offsets across month and year boundaries", () => {
    expect(addDaysISO("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysISO("2026-03-01", -1)).toBe("2026-02-28");
    expect(listDatesISO("2026-12-30", 3)).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
    ]);
  });

  it("classifies weekday, weekend and holiday", () => {
    expect(dayTypeForDate("2026-12-10", new Set())).toBe("weekday");
    expect(dayTypeForDate("2026-12-12", new Set())).toBe("weekend");
    expect(dayTypeForDate("2026-12-10", new Set(["2026-12-10"]))).toBe("holiday");
  });

  it("marks slots inside the 15-minute tolerance as past", () => {
    const now = new Date("2026-12-10T10:00:00.000Z");
    expect(isPastSlot(new Date("2026-12-10T10:15:00.000Z"), now)).toBe(true);
    expect(isPastSlot(new Date("2026-12-10T10:16:00.000Z"), now)).toBe(false);
  });

  it("detects overlapping time ranges", () => {
    expect(timeRangesOverlap("10:00", "12:00", "11:00", "13:00")).toBe(true);
    expect(timeRangesOverlap("10:00", "12:00", "12:00", "13:00")).toBe(false);
  });
});
