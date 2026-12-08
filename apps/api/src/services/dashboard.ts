import {
  addDaysISO,
  formatInTimeZone,
  venueDateEnd,
  venueDateISO,
  venueDateStart,
  type Dashboard,
} from "@arenaku/shared";
import { prisma } from "../lib/db.js";
import { getVenue } from "./venue.js";
import { getAdminSchedule } from "./availability.js";
import { serializeAdminBookingSummary } from "./serializers.js";

export async function getDashboard(dateInput?: string, now = new Date()): Promise<Dashboard> {
  const venue = await getVenue();
  const tz = venue.timezone;
  const date = dateInput ?? venueDateISO(now, tz);
  const start = venueDateStart(date, tz);
  const end = venueDateEnd(date, tz);
  const yesterday = addDaysISO(date, -1);
  const yesterdayStart = venueDateStart(yesterday, tz);
  const yesterdayEnd = venueDateEnd(yesterday, tz);
  const monthStart = venueDateStart(`${date.slice(0, 7)}-01`, tz);

  const [
    bookingsToday,
    bookingsYesterday,
    paymentsToday,
    paymentsMonth,
    holds,
    refundsRequested,
    notificationsFailed,
    paymentsReview,
    nextBookings,
    courtCounts,
    openBookings,
    unpaidBookingRows,
    cashPayments,
    schedule,
  ] = await Promise.all([
    prisma.booking.count({
      where: { startAt: { gte: start, lt: end }, status: { in: ["confirmed", "completed"] } },
    }),
    prisma.booking.count({
      where: {
        startAt: { gte: yesterdayStart, lt: yesterdayEnd },
        status: { in: ["confirmed", "completed"] },
      },
    }),
    prisma.payment.aggregate({
      where: { status: "paid", paidAt: { gte: start, lt: end } },
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: { status: "paid", paidAt: { gte: monthStart, lt: end } },
      _sum: { amount: true },
    }),
    prisma.booking.count({
      where: { status: "pending_payment", holdUntil: { gt: now } },
    }),
    prisma.refund.count({ where: { status: "requested" } }),
    prisma.notificationJob.count({ where: { status: "failed" } }),
    prisma.payment.count({ where: { OR: [{ needsReview: true }, { isOrphan: true }, { isDuplicate: true }] } }),
    prisma.booking.findMany({
      where: { startAt: { gte: now, lt: end }, status: { in: ["confirmed", "pending_payment"] } },
      include: { court: true, customer: true },
      orderBy: { startAt: "asc" },
      take: 5,
    }),
    prisma.court.findMany({ where: { isActive: true }, select: { id: true, name: true } }),
    prisma.booking.count({
      where: { startAt: { gte: start, lt: end }, status: "confirmed" },
    }),
    prisma.booking.findMany({
      where: {
        startAt: { gte: start, lt: end },
        status: { in: ["confirmed", "completed"] },
      },
      select: { totalPrice: true, paidAmount: true },
    }),
    prisma.payment.aggregate({
      where: {
        status: "paid",
        method: "cash",
        paidAt: { gte: start, lt: end },
      },
      _sum: { amount: true },
    }),
    getAdminSchedule(date),
  ]);

  const slotStatus = new Map<string, { booked: number; total: number }>();
  for (const court of courtCounts) slotStatus.set(court.id, { booked: 0, total: 0 });
  for (const court of schedule.courts) {
    const entry = slotStatus.get(court.id) ?? { booked: 0, total: 0 };
    entry.total += court.slots.length;
    entry.booked += court.slots.filter(
      (slot) => slot.status === "booked" || slot.booking !== null,
    ).length;
    slotStatus.set(court.id, entry);
  }
  const bookedTotal = [...slotStatus.values()].reduce((sum, item) => sum + item.booked, 0);
  const slotsTotal = [...slotStatus.values()].reduce((sum, item) => sum + item.total, 0);

  const localTime = formatInTimeZone(now, tz, "HH:mm");
  const afterCloseHour = localTime >= "22:00";
  const unpaidBookings = unpaidBookingRows.filter(
    (booking) => booking.paidAmount < booking.totalPrice,
  ).length;

  return {
    date,
    bookingsToday,
    bookingsYesterday,
    revenueToday: paymentsToday._sum.amount ?? 0,
    revenueMonth: paymentsMonth._sum.amount ?? 0,
    occupancyPercent: slotsTotal > 0 ? Math.round((bookedTotal / slotsTotal) * 100) : 0,
    activeHolds: holds,
    needsAction: {
      refundsRequested,
      notificationsFailed,
      paymentsReview,
      pendingPayment: holds,
    },
    nextBookings: nextBookings.map((booking) =>
      serializeAdminBookingSummary(booking, { revealPhone: true }),
    ),
    dailyClose: {
      afterCloseHour,
      openBookings,
      unpaidBookings,
      unresolvedPayments: paymentsReview,
      failedNotifications: notificationsFailed,
      cashTotal: cashPayments._sum.amount ?? 0,
    },
    courtOccupancy: courtCounts.map((court) => {
      const entry = slotStatus.get(court.id) ?? { booked: 0, total: 0 };
      return { courtId: court.id, name: court.name, booked: entry.booked, total: entry.total };
    }),
  };
}
