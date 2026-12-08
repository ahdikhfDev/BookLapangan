import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import type { DayType } from "./constants.js";

export { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export const VENUE_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateISO(value: string): boolean {
  if (!VENUE_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
  );
}

/** Calendar date in the venue timezone, formatted YYYY-MM-DD. */
export function venueDateISO(date: Date, timezone: string): string {
  return formatInTimeZone(date, timezone, "yyyy-MM-dd");
}

/** Start of a venue calendar day, returned as a UTC instant. */
export function venueDateStart(dateISO: string, timezone: string): Date {
  return fromZonedTime(`${dateISO}T00:00:00`, timezone);
}

export function venueDateEnd(dateISO: string, timezone: string): Date {
  return venueDateStart(addDaysISO(dateISO, 1), timezone);
}

/** Combine a venue-local calendar date and HH:mm time into a UTC instant. */
export function venueDateTime(dateISO: string, time: string, timezone: string): Date {
  return fromZonedTime(`${dateISO}T${normalizeTime(time)}:00`, timezone);
}

export function venueDateISOOf(date: Date, timezone: string): string {
  return formatInTimeZone(date, timezone, "yyyy-MM-dd");
}

export function normalizeTime(time: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) throw new Error(`Invalid time: ${time}`);
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) throw new Error(`Invalid time: ${time}`);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function timeToMinutes(time: string): number {
  const [h, m] = normalizeTime(time).split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function timeRangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  return timeToMinutes(aStart) < timeToMinutes(bEnd) && timeToMinutes(bStart) < timeToMinutes(aEnd);
}

/** Add days to an ISO calendar date without timezone drift. */
export function addDaysISO(dateISO: string, days: number): string {
  const [y, m, d] = dateISO.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function diffDaysISO(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  return Math.round(
    (Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / (24 * 60 * 60 * 1000),
  );
}

/** 0 = Sunday … 6 = Saturday for a calendar date. */
export function weekdayOfISO(dateISO: string): number {
  const [y, m, d] = dateISO.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
}

export function dayTypeForDate(dateISO: string, holidayDates: ReadonlySet<string>): DayType {
  if (holidayDates.has(dateISO)) return "holiday";
  const day = weekdayOfISO(dateISO);
  return day === 0 || day === 6 ? "weekend" : "weekday";
}

/**
 * Holiday and Closure dates are persisted as UTC midnight of the venue-local
 * calendar date (per docs/09). Never re-convert them with the venue timezone.
 */
export function calendarDateToUTCMidnight(dateISO: string): Date {
  return new Date(`${dateISO}T00:00:00.000Z`);
}

export function utcMidnightToDateISO(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function isPastSlot(startAt: Date, now: Date, toleranceMinutes = 15): boolean {
  return startAt.getTime() <= now.getTime() + toleranceMinutes * 60_000;
}

/** "8 Des 2026" */
export function formatDateID(date: Date | string, timezone = "Asia/Jakarta"): string {
  const value =
    typeof date === "string" && VENUE_DATE_RE.test(date)
      ? date
      : typeof date === "string"
        ? venueDateISOOf(new Date(date), timezone)
        : venueDateISOOf(date, timezone);
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(calendarDateToUTCMidnight(value));
}

/** "Senin, 8 Desember 2026" */
export function formatDateLongID(date: Date | string, timezone = "Asia/Jakarta"): string {
  const value =
    typeof date === "string" && VENUE_DATE_RE.test(date)
      ? date
      : typeof date === "string"
        ? venueDateISOOf(new Date(date), timezone)
        : venueDateISOOf(date, timezone);
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(calendarDateToUTCMidnight(value));
}

export function formatWeekdayID(dateISO: string): string {
  return new Intl.DateTimeFormat("id-ID", { weekday: "short", timeZone: "UTC" }).format(
    calendarDateToUTCMidnight(dateISO),
  );
}

/** "19.00" in venue time */
export function formatTimeID(date: Date, timezone = "Asia/Jakarta"): string {
  return formatInTimeZone(date, timezone, "HH.mm");
}

/** "19.00–20.00" */
export function formatTimeRangeID(start: Date, end: Date, timezone = "Asia/Jakarta"): string {
  return `${formatTimeID(start, timezone)}–${formatTimeID(end, timezone)}`;
}

/** "8 Des 2026, 19.00" */
export function formatDateTimeID(date: Date, timezone = "Asia/Jakarta"): string {
  return `${formatDateID(date, timezone)}, ${formatTimeID(date, timezone)}`;
}

/** "Senin, 8 Des 2026 · 19.00–20.00" */
export function formatBookingScheduleID(
  start: Date,
  end: Date,
  timezone = "Asia/Jakarta",
): string {
  return `${formatDateLongID(start, timezone)} · ${formatTimeRangeID(start, end, timezone)}`;
}

export function listDatesISO(fromISO: string, days: number): string[] {
  return Array.from({ length: days }, (_, i) => addDaysISO(fromISO, i));
}

/** Human countdown: 14:32 (mm:ss). */
export function formatCountdown(msRemaining: number): string {
  const total = Math.max(0, Math.floor(msRemaining / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
