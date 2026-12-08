import { Router } from "express";
import {
  AppError,
  customerUpdateSchema,
  maskPhone,
  paginationSchema,
  venueDateISO,
  type AdminCustomer,
} from "@arenaku/shared";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/db.js";
import { requireRole } from "../../middleware/auth.js";
import { getVenue } from "../../services/venue.js";
import { auditFromRequest } from "../../services/audit.js";
import { maskName } from "../../services/serializers.js";
import { markQueuedJobsSkipped } from "../../services/notifications.js";

export const customersRouter = Router();

customersRouter.get("/customers", async (req, res) => {
  const pagination = paginationSchema.parse(req.query);
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const where: Prisma.CustomerWhereInput = {};
  if (q.length >= 2) {
    const digits = q.replace(/\D/g, "");
    where.OR = [
      { name: { contains: q } },
      ...(digits.length >= 2 ? [{ phone: { contains: digits } }] : []),
    ];
  }

  const [total, rows] = await Promise.all([
    prisma.customer.count({ where }),
    prisma.customer.findMany({
      where,
      include: {
        _count: { select: { bookings: true } },
        bookings: { orderBy: { startAt: "desc" }, take: 1, select: { startAt: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (pagination.page - 1) * pagination.limit,
      take: pagination.limit,
    }),
  ]);

  const data: AdminCustomer[] = rows.map((customer) => ({
    id: customer.id,
    name: maskName(customer.name),
    phone: maskPhone(customer.phone),
    email: customer.email,
    waConsentAt: customer.waConsentAt?.toISOString() ?? null,
    waOptOutAt: customer.waOptOutAt?.toISOString() ?? null,
    notes: customer.notes,
    bookingCount: customer._count.bookings,
    lastBookingAt: customer.bookings[0]?.startAt.toISOString() ?? null,
    createdAt: customer.createdAt.toISOString(),
  }));

  res.json({
    data,
    meta: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / pagination.limit)),
    },
  });
});

customersRouter.get("/customers/:id", async (req, res) => {
  const venue = await getVenue();
  const customer = await prisma.customer.findUnique({
    where: { id: String(req.params.id) },
    include: {
      bookings: {
        include: { court: true },
        orderBy: { startAt: "desc" },
        take: 30,
      },
    },
  });
  if (!customer) throw new AppError("BOOKING_NOT_FOUND", { message: "Pelanggan tidak ditemukan." });

  const today = venueDateISO(new Date(), venue.timezone);
  const hasToday = customer.bookings.some(
    (booking) => venueDateISO(booking.startAt, venue.timezone) === today,
  );
  const reveal = req.auth?.user.role === "admin" || hasToday;

  res.json({
    data: {
      id: customer.id,
      name: customer.name,
      phone: reveal ? customer.phone : maskPhone(customer.phone),
      phoneMasked: maskPhone(customer.phone),
      email: customer.email,
      waConsentAt: customer.waConsentAt?.toISOString() ?? null,
      waOptOutAt: customer.waOptOutAt?.toISOString() ?? null,
      notes: customer.notes,
      createdAt: customer.createdAt.toISOString(),
      bookings: customer.bookings.map((booking) => ({
        id: booking.id,
        code: booking.code,
        courtName: booking.court.name,
        startAt: booking.startAt.toISOString(),
        status: booking.status,
        totalPrice: booking.totalPrice,
        paidAmount: booking.paidAmount,
      })),
    },
  });
});

customersRouter.patch("/customers/:id", requireRole("admin"), async (req, res) => {
  const body = customerUpdateSchema.parse(req.body);
  const before = await prisma.customer.findUnique({ where: { id: String(req.params.id) } });
  if (!before) throw new AppError("BOOKING_NOT_FOUND", { message: "Pelanggan tidak ditemukan." });

  const updated = await prisma.customer.update({
    where: { id: before.id },
    data: {
      ...(body.notes !== undefined ? { notes: body.notes } : {}),
      ...(body.waOptOut !== undefined
        ? { waOptOutAt: body.waOptOut ? new Date() : null }
        : {}),
    },
  });
  await auditFromRequest(req, {
    action: "customer.update",
    entityType: "customer",
    entityId: updated.id,
    before: { notes: before.notes, waOptOutAt: before.waOptOutAt },
    after: { notes: updated.notes, waOptOutAt: updated.waOptOutAt },
  });
  if (body.waOptOut === true) {
    await markQueuedJobsSkipped(updated.id, "opt_out");
  }
  res.json({ data: { id: updated.id } });
});
