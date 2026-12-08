import {
  addDaysISO,
  diffDaysISO,
  isValidDateISO,
  venueDateISO,
  venueDateStart,
  AppError,
  type OccupancyReport,
  type RevenueReport,
} from "@arenaku/shared";
import { prisma } from "../lib/db.js";
import { getVenue } from "./venue.js";
import { generateSlotStarts } from "./availability.js";

function assertRange(from: string, to: string): void {
  if (!isValidDateISO(from) || !isValidDateISO(to)) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Rentang tanggal tidak valid.",
      details: [{ field: "from", message: "Format YYYY-MM-DD" }],
    });
  }
  if (from > to) {
    throw new AppError("VALIDATION_ERROR", { message: "Tanggal awal harus sebelum tanggal akhir." });
  }
  if (diffDaysISO(to, from) > 366) {
    throw new AppError("VALIDATION_ERROR", { message: "Rentang maksimal 366 hari." });
  }
}

export async function getRevenueReport(from: string, to: string): Promise<RevenueReport> {
  assertRange(from, to);
  const venue = await getVenue();
  const tz = venue.timezone;
  const start = venueDateStart(from, tz);
  const end = venueDateStart(addDaysISO(to, 1), tz);

  const [payments, refunds, bookings, methods] = await Promise.all([
    prisma.payment.findMany({
      where: { status: "paid", paidAt: { gte: start, lt: end } },
      select: { amount: true, paidAt: true, method: true },
    }),
    prisma.refund.findMany({
      where: { status: "processed", processedAt: { gte: start, lt: end } },
      select: { amount: true, processedAt: true },
    }),
    prisma.booking.findMany({
      where: {
        startAt: { gte: start, lt: end },
        status: { in: ["confirmed", "completed", "no_show"] },
      },
      select: {
        totalPrice: true,
        paidAmount: true,
        status: true,
        source: true,
        startAt: true,
      },
    }),
    prisma.payment.groupBy({
      by: ["method"],
      where: { status: "paid", paidAt: { gte: start, lt: end } },
      _sum: { amount: true },
      _count: { _all: true },
    }),
  ]);

  const days = diffDaysISO(to, from) + 1;
  const dailyMap = new Map<string, { revenue: number; refunds: number; bookings: number }>();
  for (let i = 0; i < days; i += 1) {
    dailyMap.set(addDaysISO(from, i), { revenue: 0, refunds: 0, bookings: 0 });
  }

  let revenue = 0;
  for (const payment of payments) {
    revenue += payment.amount;
    if (!payment.paidAt) continue;
    const key = venueDateISO(payment.paidAt, tz);
    const row = dailyMap.get(key);
    if (row) row.revenue += payment.amount;
  }

  let refundTotal = 0;
  for (const refund of refunds) {
    refundTotal += refund.amount;
    if (!refund.processedAt) continue;
    const key = venueDateISO(refund.processedAt, tz);
    const row = dailyMap.get(key);
    if (row) row.refunds += refund.amount;
  }

  const byStatusMap = new Map<string, number>();
  let bookingValue = 0;
  let receivables = 0;
  let onlineCount = 0;
  let manualCount = 0;
  for (const booking of bookings) {
    bookingValue += booking.totalPrice;
    receivables += Math.max(0, booking.totalPrice - booking.paidAmount);
    byStatusMap.set(booking.status, (byStatusMap.get(booking.status) ?? 0) + 1);
    if (booking.source === "online") onlineCount += 1;
    else manualCount += 1;
    const row = dailyMap.get(venueDateISO(booking.startAt, tz));
    if (row) row.bookings += 1;
  }

  return {
    from,
    to,
    totals: {
      revenue,
      refunds: refundTotal,
      netRevenue: revenue - refundTotal,
      bookingValue,
      receivables,
      bookingCount: bookings.length,
      onlineCount,
      manualCount,
    },
    daily: [...dailyMap.entries()].map(([date, row]) => ({
      date,
      revenue: row.revenue,
      refunds: row.refunds,
      net: row.revenue - row.refunds,
      bookings: row.bookings,
    })),
    byMethod: methods.map((method) => ({
      method: method.method ?? "other",
      total: method._sum.amount ?? 0,
      count: method._count._all,
    })),
    byStatus: [...byStatusMap.entries()].map(([status, count]) => ({
      status: status as never,
      count,
    })),
  };
}

export async function getOccupancyReport(from: string, to: string): Promise<OccupancyReport> {
  assertRange(from, to);
  const venue = await getVenue();
  const tz = venue.timezone;
  const start = venueDateStart(from, tz);
  const end = venueDateStart(addDaysISO(to, 1), tz);
  const days = diffDaysISO(to, from) + 1;

  const [courts, bookedByCourt] = await Promise.all([
    prisma.court.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
    prisma.bookingSlot.groupBy({
      by: ["courtId"],
      where: {
        startAt: { gte: start, lt: end },
        booking: { status: { in: ["confirmed", "completed", "no_show", "pending_payment"] } },
      },
      _count: { _all: true },
    }),
  ]);

  const slotsPerDay = generateSlotStarts(venue).length;
  const totalSlots = slotsPerDay * days;
  const bookedMap = new Map(bookedByCourt.map((row) => [row.courtId, row._count._all]));

  const rows = courts.map((court) => {
    const bookedSlots = bookedMap.get(court.id) ?? 0;
    return {
      courtId: court.id,
      name: court.name,
      bookedSlots,
      totalSlots,
      percent: totalSlots > 0 ? Math.round((bookedSlots / totalSlots) * 100) : 0,
    };
  });

  const overallBooked = rows.reduce((sum, row) => sum + row.bookedSlots, 0);
  const overallTotal = rows.reduce((sum, row) => sum + row.totalSlots, 0);

  return {
    from,
    to,
    courts: rows,
    overallPercent: overallTotal > 0 ? Math.round((overallBooked / overallTotal) * 100) : 0,
  };
}
