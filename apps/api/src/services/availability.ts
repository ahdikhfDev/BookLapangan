import {
  addDaysISO,
  calendarDateToUTCMidnight,
  dayTypeForDate,
  isPastSlot,
  isValidDateISO,
  minutesToTime,
  timeRangesOverlap,
  timeToMinutes,
  venueDateEnd,
  venueDateISO,
  venueDateStart,
  venueDateTime,
  AppError,
  type AdminSchedule,
  type Availability,
  type DayType,
  type SlotStatus,
} from "@arenaku/shared";
import { prisma } from "../lib/db.js";
import { getVenue } from "./venue.js";
import { pickPrice, type PriceRuleLike } from "./pricing.js";
import type { Court, Closure } from "@prisma/client";

export const PUBLIC_BOOKING_WINDOW_DAYS = 14;

export function assertPublicDateWindow(dateISO: string, timezone: string, now = new Date()): void {
  const today = venueDateISO(now, timezone);
  if (!isValidDateISO(dateISO)) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Tanggal tidak valid.",
      details: [{ field: "date", message: "Format tanggal harus YYYY-MM-DD" }],
    });
  }
  if (dateISO < today || dateISO > addDaysISO(today, PUBLIC_BOOKING_WINDOW_DAYS - 1)) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Tanggal di luar jendela pemesanan (hari ini sampai 13 hari ke depan).",
      details: [{ field: "date", message: "Pilih tanggal dalam 14 hari ke depan" }],
    });
  }
}

export async function getHolidayDates(dateISO: string): Promise<Set<string>> {
  const holiday = await prisma.holiday.findUnique({
    where: { date: calendarDateToUTCMidnight(dateISO) },
  });
  return new Set(holiday ? [dateISO] : []);
}

export function generateSlotStarts(venue: {
  openTime: string;
  closeTime: string;
  slotMinutes: number;
}): Array<{ startTime: string; endTime: string }> {
  const open = timeToMinutes(venue.openTime);
  const close = timeToMinutes(venue.closeTime);
  const step = venue.slotMinutes;
  const slots: Array<{ startTime: string; endTime: string }> = [];
  for (let start = open; start + step <= close; start += step) {
    slots.push({ startTime: minutesToTime(start), endTime: minutesToTime(start + step) });
  }
  return slots;
}

function closureFor(
  closures: Closure[],
  courtId: string,
  startTime: string,
  endTime: string,
): Closure | null {
  return (
    closures.find(
      (closure) =>
        (closure.courtId === null || closure.courtId === courtId) &&
        timeRangesOverlap(closure.startTime, closure.endTime, startTime, endTime),
    ) ?? null
  );
}

interface SlotBuildInput {
  venue: Awaited<ReturnType<typeof getVenue>>;
  courts: Court[];
  dateISO: string;
  dayType: DayType;
  rules: PriceRuleLike[];
  closures: Closure[];
  slots: Array<{
    courtId: string;
    startAt: Date;
    booking?: {
      id: string;
      code: string;
      status: string;
      source: string;
      totalPrice: number;
      paidAmount: number;
      customer: { name: string };
    } | null;
  }>;
  now: Date;
  withBookingDetail: boolean;
}

function buildSchedule(input: SlotBuildInput): AdminSchedule {
  const { venue, courts, dateISO, dayType, rules, closures, slots, now, withBookingDetail } = input;
  const slotMap = new Map(slots.map((slot) => [`${slot.courtId}:${slot.startAt.toISOString()}`, slot]));
  const candidates = generateSlotStarts(venue);
  const tz = venue.timezone || "Asia/Jakarta";

  const resultCourts = courts.map((court) => {
    const courtSlots = candidates.map(({ startTime, endTime }) => {
      const startAt = venueDateTime(dateISO, startTime, tz);
      const endAt = venueDateTime(dateISO, endTime, tz);
      const closure = closureFor(closures, court.id, startTime, endTime);
      const booked = slotMap.get(`${court.id}:${startAt.toISOString()}`);
      const price = pickPrice(rules, court.id, dayType, startTime, court.basePricePerHour);

      let status: SlotStatus = "available";
      if (withBookingDetail) {
        if (booked?.booking) status = "booked";
        else if (closure) status = "closed";
        else if (isPastSlot(startAt, now)) status = "past";
      } else {
        if (isPastSlot(startAt, now)) status = "past";
        else if (closure) status = "closed";
        else if (booked) status = "booked";
      }

      return {
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
        status,
        price: price.price,
        booking:
          withBookingDetail && booked?.booking
            ? {
                id: booked.booking.id,
                code: booked.booking.code,
                customerName: booked.booking.customer.name.split(/\s+/).slice(0, 2).join(" "),
                status: booked.booking.status as never,
                paidAmount: booked.booking.paidAmount,
                totalPrice: booked.booking.totalPrice,
                remainingAmount: Math.max(0, booked.booking.totalPrice - booked.booking.paidAmount),
                source: booked.booking.source as never,
              }
            : null,
        closure: closure ? { id: closure.id, reason: closure.reason, note: closure.note } : null,
      };
    });

    return { id: court.id, name: court.name, isActive: court.isActive, slots: courtSlots };
  });

  return {
    date: dateISO,
    dayType,
    openTime: venue.openTime,
    closeTime: venue.closeTime,
    slotMinutes: venue.slotMinutes,
    courts: resultCourts,
    closures: closures.map((closure) => ({
      id: closure.id,
      courtId: closure.courtId,
      courtName: closure.courtId
        ? (courts.find((court) => court.id === closure.courtId)?.name ?? null)
        : null,
      startTime: closure.startTime,
      endTime: closure.endTime,
      reason: closure.reason,
      note: closure.note,
    })),
  };
}

async function loadScheduleData(dateISO: string, courtId?: string) {
  const venue = await getVenue();
  const dateStart = venueDateStart(dateISO, venue.timezone);
  const dateEnd = venueDateEnd(dateISO, venue.timezone);

  const [holiday, courts, rules, closures, slots] = await Promise.all([
    prisma.holiday.findUnique({ where: { date: calendarDateToUTCMidnight(dateISO) } }),
    prisma.court.findMany({
      where: courtId ? { id: courtId } : {},
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.priceRule.findMany({ where: { deletedAt: null } }),
    prisma.closure.findMany({
      where: {
        date: calendarDateToUTCMidnight(dateISO),
        ...(courtId ? { OR: [{ courtId }, { courtId: null }] } : {}),
      },
    }),
    prisma.bookingSlot.findMany({
      where: { startAt: { gte: dateStart, lt: dateEnd } },
      include: {
        booking: {
          select: {
            id: true,
            code: true,
            status: true,
            source: true,
            totalPrice: true,
            paidAmount: true,
            customer: { select: { name: true } },
          },
        },
      },
    }),
  ]);

  const dayType = dayTypeForDate(dateISO, new Set(holiday ? [dateISO] : []));
  return { venue, courts, rules: rules as PriceRuleLike[], closures, slots, dayType };
}

export async function getAdminSchedule(
  dateISO: string,
  courtId?: string,
): Promise<AdminSchedule> {
  if (!isValidDateISO(dateISO)) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Tanggal tidak valid.",
      details: [{ field: "date", message: "Format tanggal harus YYYY-MM-DD" }],
    });
  }
  const data = await loadScheduleData(dateISO, courtId);
  return buildSchedule({
    ...data,
    dateISO,
    now: new Date(),
    withBookingDetail: true,
  });
}

export async function getPublicAvailability(
  dateISO: string,
  courtId?: string,
  now = new Date(),
): Promise<Availability> {
  const venue = await getVenue();
  assertPublicDateWindow(dateISO, venue.timezone, now);

  const data = await loadScheduleData(dateISO, courtId);
  const schedule = buildSchedule({
    ...data,
    dateISO,
    now,
    withBookingDetail: false,
  });

  return {
    date: schedule.date,
    dayType: schedule.dayType,
    openTime: schedule.openTime,
    closeTime: schedule.closeTime,
    slotMinutes: schedule.slotMinutes,
    courts: schedule.courts
      .filter((court) => court.isActive)
      .map((court) => ({
        courtId: court.id,
        name: court.name,
        photoUrl: data.courts.find((item) => item.id === court.id)?.photoUrl ?? null,
        slots: court.slots.map((slot) => ({
          startAt: slot.startAt,
          endAt: slot.endAt,
          price: slot.price,
          status: slot.status,
          closureReason: slot.closure?.reason ?? null,
        })),
      })),
  };
}
