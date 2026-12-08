import { Router } from "express";
import {
  AppError,
  cancelBookingSchema,
  createBookingSchema,
  createRescheduleSchema,
  lookupBookingSchema,
  type PublicCourt,
} from "@arenaku/shared";
import { prisma } from "../../lib/db.js";
import { getVenue } from "../../services/venue.js";
import { getPublicAvailability } from "../../services/availability.js";
import {
  cancelBookingAsCustomer,
  createPublicBooking,
  findPublicBooking,
  lookupBooking,
  requestReschedule,
} from "../../services/bookings.js";
import { preparePayment, settleMockPayment } from "../../services/payments.js";
import { serializePublicBooking } from "../../services/serializers.js";
import { BOOKING_COOKIE, bookingCookieOptions, signBookingGrant } from "../../lib/cookies.js";
import { requireBookingAccess } from "../../lib/booking-access.js";
import { rateLimit } from "../../middleware/rate-limit.js";
import { enqueueNotification } from "../../services/notifications.js";

export const publicRouter = Router();

publicRouter.get("/venue", async (_req, res) => {
  const venue = await getVenue();
  res.json({
    data: {
      id: venue.id,
      name: venue.name,
      address: venue.address,
      phone: venue.phone,
      timezone: venue.timezone,
      openTime: venue.openTime,
      closeTime: venue.closeTime,
      slotMinutes: venue.slotMinutes,
      depositPercent: venue.depositPercent,
      cancelCutoffHours: venue.cancelCutoffHours,
      termsText: venue.termsText,
    },
  });
});

publicRouter.get("/courts", async (_req, res) => {
  const [courts, rules] = await Promise.all([
    prisma.court.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.priceRule.findMany({ where: { deletedAt: null } }),
  ]);

  const data: PublicCourt[] = courts.map((court) => {
    const prices = [
      court.basePricePerHour,
      ...rules
        .filter((rule) => rule.courtId === null || rule.courtId === court.id)
        .map((rule) => rule.pricePerHour),
    ];
    return {
      id: court.id,
      name: court.name,
      description: court.description,
      photoUrl: court.photoUrl,
      basePricePerHour: court.basePricePerHour,
      startingPrice: Math.min(...prices),
      isActive: court.isActive,
      sortOrder: court.sortOrder,
    };
  });

  res.json({ data });
});

publicRouter.get("/availability", async (req, res) => {
  const date = typeof req.query.date === "string" ? req.query.date : "";
  const courtId = typeof req.query.courtId === "string" ? req.query.courtId : undefined;
  if (!date) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Parameter tanggal wajib diisi.",
      details: [{ field: "date", message: "Wajib diisi" }],
    });
  }
  const availability = await getPublicAvailability(date, courtId);
  res.json({ data: availability });
});

publicRouter.post(
  "/bookings",
  rateLimit({ windowMs: 10 * 60 * 1000, max: 5, key: (req) => `booking:${req.ip}` }),
  async (req, res) => {
    const body = createBookingSchema.parse(req.body);
    const idempotencyKey = req.header("idempotency-key") ?? "";
    const result = await createPublicBooking(body, idempotencyKey, {
      ip: req.ip,
      userAgent: req.header("user-agent"),
    });

    res.cookie(BOOKING_COOKIE, signBookingGrant(result.code), bookingCookieOptions());
    const booking = await findPublicBooking(result.code);
    if (!booking) throw new AppError("BOOKING_NOT_FOUND");
    const venue = await getVenue();
    res.status(result.replayed ? 200 : 201).json({
      data: serializePublicBooking(booking, venue),
    });
  },
);

publicRouter.post(
  "/bookings/lookup",
  rateLimit({ windowMs: 10 * 60 * 1000, max: 10, key: (req) => `lookup:${req.ip}` }),
  async (req, res) => {
    const body = lookupBookingSchema.parse(req.body);
    const booking = await lookupBooking(body.code, body.phoneLast4);
    if (!booking) {
      throw new AppError("BOOKING_NOT_FOUND");
    }
    res.cookie(BOOKING_COOKIE, signBookingGrant(booking.code), bookingCookieOptions());
    const venue = await getVenue();
    res.json({ data: serializePublicBooking(booking, venue) });
  },
);

publicRouter.get("/bookings/:code", async (req, res) => {
  const code = String(req.params.code ?? "").toUpperCase();
  requireBookingAccess(req, code);
  const booking = await findPublicBooking(code);
  if (!booking) throw new AppError("BOOKING_NOT_FOUND");
  const venue = await getVenue();
  res.json({ data: serializePublicBooking(booking, venue) });
});

publicRouter.post(
  "/bookings/:code/payment",
  rateLimit({
    windowMs: 60 * 1000,
    max: 5,
    key: (req) => `payment:${String(req.params.code)}`,
  }),
  async (req, res) => {
    const code = String(req.params.code ?? "").toUpperCase();
    requireBookingAccess(req, code);
    const result = await preparePayment(code);
    const booking = await findPublicBooking(code);
    if (!booking) throw new AppError("BOOKING_NOT_FOUND");
    const venue = await getVenue();
    res.json({
      data: {
        booking: serializePublicBooking(booking, venue),
        payment: result.payment
          ? {
              id: result.payment.id,
              status: result.payment.status,
              amount: result.payment.amount,
              snapRedirectUrl: result.payment.snapRedirectUrl,
              expiresAt: result.payment.expiresAt?.toISOString() ?? null,
            }
          : null,
      },
    });
  },
);

publicRouter.post("/bookings/:code/payments/mock-settle", async (req, res) => {
  const code = String(req.params.code ?? "").toUpperCase();
  requireBookingAccess(req, code);
  await settleMockPayment(code);
  const booking = await findPublicBooking(code);
  if (!booking) throw new AppError("BOOKING_NOT_FOUND");
  const venue = await getVenue();
  res.json({ data: serializePublicBooking(booking, venue) });
});

publicRouter.post("/bookings/:code/cancel", async (req, res) => {
  const code = String(req.params.code ?? "").toUpperCase();
  requireBookingAccess(req, code);
  const body = cancelBookingSchema.parse(req.body);
  await cancelBookingAsCustomer({
    code,
    reason: body.reason,
    ip: req.ip,
    userAgent: req.header("user-agent"),
  });
  const booking = await findPublicBooking(code);
  if (!booking) throw new AppError("BOOKING_NOT_FOUND");
  const venue = await getVenue();
  res.json({ data: serializePublicBooking(booking, venue) });
});

publicRouter.post("/bookings/:code/reschedule-requests", async (req, res) => {
  const code = String(req.params.code ?? "").toUpperCase();
  requireBookingAccess(req, code);
  const body = createRescheduleSchema.parse(req.body);
  const request = await requestReschedule({
    code,
    requestedCourtId: body.requestedCourtId,
    requestedStartAt: body.requestedStartAt,
    reason: body.reason,
    ip: req.ip,
    userAgent: req.header("user-agent"),
  });
  const venue = await getVenue();
  res.status(201).json({
    data: {
      id: request.id,
      status: request.status,
      requestedStartAt: request.requestedStartAt.toISOString(),
      requestedEndAt: request.requestedEndAt.toISOString(),
      courtName: request.requestedCourt.name,
      notice: `Permintaan dikirim. Admin akan menghubungi kamu. Batas ${venue.cancelCutoffHours} jam sebelum jadwal.`,
    },
  });
});

/** Development-only helper used by the status page banner. */
publicRouter.post("/bookings/:code/wa-retry", async (req, res) => {
  const code = String(req.params.code ?? "").toUpperCase();
  requireBookingAccess(req, code);
  const booking = await prisma.booking.findUnique({ where: { code } });
  if (!booking) throw new AppError("BOOKING_NOT_FOUND");
  const result = await enqueueNotification({
    bookingId: booking.id,
    template: "booking_confirmed",
    dedupeKey: `retry:${Date.now()}`,
    force: true,
  });
  res.json({ data: result });
});
