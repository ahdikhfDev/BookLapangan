import { Router } from "express";
import {
  AppError,
  BOOKING_STATUSES,
  bookingStatusActionSchema,
  isValidDateISO,
  manualBookingSchema,
  manualPaymentSchema,
  notificationRetrySchema,
  paginationSchema,
  venueDateEnd,
  venueDateISO,
  venueDateStart,
  type AuditEntry,
} from "@arenaku/shared";
import { prisma } from "../../lib/db.js";
import { getVenue } from "../../services/venue.js";
import {
  changeBookingStatus,
  createManualBooking,
} from "../../services/bookings.js";
import { recordManualPayment } from "../../services/payments.js";
import { enqueueNotification } from "../../services/notifications.js";
import { requireRole } from "../../middleware/auth.js";
import {
  adminBookingDetailInclude,
  adminBookingSummaryInclude,
  serializeAdminBookingDetail,
  serializeAdminBookingSummary,
} from "../../services/serializers.js";

export const bookingsRouter = Router();

function canRevealPhone(role: string, startAt: Date, timezone: string): boolean {
  if (role === "admin") return true;
  return venueDateISO(startAt, timezone) === venueDateISO(new Date(), timezone);
}

bookingsRouter.get("/", async (req, res) => {
  const venue = await getVenue();
  const pagination = paginationSchema.parse(req.query);
  const page = pagination.page;
  const limit = pagination.limit;
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const courtId = typeof req.query.courtId === "string" ? req.query.courtId : undefined;
  const date = typeof req.query.date === "string" && isValidDateISO(req.query.date) ? req.query.date : undefined;
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const sort = req.query.sort === "createdAt" ? "createdAt" : "startAt";

  const where: NonNullable<Parameters<typeof prisma.booking.findMany>[0]>["where"] = {};
  if (status && BOOKING_STATUSES.includes(status as never)) where.status = status;
  if (courtId) where.courtId = courtId;
  if (date) {
    where.startAt = {
      gte: venueDateStart(date, venue.timezone),
      lt: venueDateEnd(date, venue.timezone),
    };
  }
  if (q.length >= 2) {
    const digits = q.replace(/\D/g, "");
    where.OR = [
      { code: { contains: q.toUpperCase() } },
      { customer: { name: { contains: q } } },
      ...(digits.length >= 2 ? [{ customer: { phone: { contains: digits } } }] : []),
      ...(digits.length >= 4 ? [{ customer: { phone: { endsWith: digits.slice(-4) } } }] : []),
    ];
  }

  const [total, rows] = await Promise.all([
    prisma.booking.count({ where }),
    prisma.booking.findMany({
      where,
      include: adminBookingSummaryInclude,
      orderBy: { [sort]: sort === "createdAt" ? "desc" : "asc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  res.json({
    data: rows.map((booking) =>
      serializeAdminBookingSummary(booking, {
        revealPhone: canRevealPhone(req.auth?.user.role ?? "staff", booking.startAt, venue.timezone),
      }),
    ),
    meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  });
});

bookingsRouter.get("/:id", async (req, res) => {
  const venue = await getVenue();
  const booking = await prisma.booking.findUnique({
    where: { id: String(req.params.id) },
    include: adminBookingDetailInclude,
  });
  if (!booking) throw new AppError("BOOKING_NOT_FOUND");

  const paymentIds = booking.payments.map((payment) => payment.id);
  const auditRows = await prisma.auditLog.findMany({
    where: {
      OR: [
        { entityType: "booking", entityId: booking.id },
        { entityType: "payment", entityId: { in: paymentIds.length ? paymentIds : ["none"] } },
        { entityType: "refund", entityId: { in: booking.refunds.map((refund) => refund.id) } },
      ],
    },
    include: { actor: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  const data = serializeAdminBookingDetail(booking, {
    revealPhone: canRevealPhone(req.auth?.user.role ?? "staff", booking.startAt, venue.timezone),
  });
  const audit: AuditEntry[] = auditRows.map((row) => ({
    id: row.id,
    actorName: row.actor?.name ?? "Sistem",
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    beforeJson: row.beforeJson,
    afterJson: row.afterJson,
    ip: row.ip,
    createdAt: row.createdAt.toISOString(),
  }));
  data.audit = audit;
  res.json({ data });
});

bookingsRouter.get("/:id/audit", async (req, res) => {
  const rows = await prisma.auditLog.findMany({
    where: { entityType: "booking", entityId: String(req.params.id) },
    include: { actor: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
  res.json({
    data: rows.map((row) => ({
      id: row.id,
      actorName: row.actor?.name ?? "Sistem",
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      beforeJson: row.beforeJson,
      afterJson: row.afterJson,
      ip: row.ip,
      createdAt: row.createdAt.toISOString(),
    })),
  });
});

bookingsRouter.post("/", async (req, res) => {
  const body = manualBookingSchema.parse(req.body);
  const result = await createManualBooking(body, {
    id: req.auth!.user.id,
    name: req.auth!.user.name,
    ip: req.ip,
    userAgent: req.header("user-agent"),
  });
  const booking = await prisma.booking.findUnique({
    where: { id: result.bookingId },
    include: adminBookingSummaryInclude,
  });
  res.status(201).json({
    data: booking
      ? serializeAdminBookingSummary(booking, { revealPhone: true })
      : { id: result.bookingId, code: result.code },
  });
});

bookingsRouter.patch("/:id/status", async (req, res) => {
  const body = bookingStatusActionSchema.parse(req.body);
  if (body.refund && req.auth!.user.role !== "admin") {
    throw new AppError("FORBIDDEN", {
      message: "Hanya admin yang bisa memproses refund.",
    });
  }
  await changeBookingStatus({
    bookingId: String(req.params.id),
    action: body.action,
    reason: body.reason,
    refund: body.refund,
    overrideReason: body.overrideReason,
    actor: {
      id: req.auth!.user.id,
      name: req.auth!.user.name,
      ip: req.ip,
      userAgent: req.header("user-agent"),
    },
  });
  const booking = await prisma.booking.findUnique({
    where: { id: String(req.params.id) },
    include: adminBookingSummaryInclude,
  });
  res.json({ data: booking ? serializeAdminBookingSummary(booking, { revealPhone: true }) : null });
});

bookingsRouter.post("/:id/payments", async (req, res) => {
  const body = manualPaymentSchema.parse(req.body);
  const result = await recordManualPayment({
    bookingId: String(req.params.id),
    ...body,
    actorUserId: req.auth!.user.id,
    actorName: req.auth!.user.name,
    ip: req.ip,
    userAgent: req.header("user-agent"),
  });
  res.status(201).json({
    data: {
      paymentId: result.payment.id,
      amount: result.payment.amount,
      method: result.payment.method,
      status: result.payment.status,
      duplicate: result.duplicate,
      confirmed: result.confirmed,
    },
  });
});

bookingsRouter.post("/:id/notifications", requireRole("admin"), async (req, res) => {
  const body = notificationRetrySchema.parse(req.body);
  const booking = await prisma.booking.findUnique({ where: { id: String(req.params.id) } });
  if (!booking) throw new AppError("BOOKING_NOT_FOUND");
  const template = body.template ?? "booking_confirmed";
  const result = await enqueueNotification({
    bookingId: booking.id,
    template,
    dedupeKey: `retry:${Date.now()}`,
    force: true,
  });
  res.status(201).json({ data: result });
});
