import { Router } from "express";
import { paginationSchema, rescheduleRejectSchema } from "@arenaku/shared";
import { prisma } from "../../lib/db.js";
import { requireRole } from "../../middleware/auth.js";
import { approveReschedule, rejectReschedule } from "../../services/bookings.js";

export const reschedulesRouter = Router();

reschedulesRouter.get("/reschedule-requests", async (req, res) => {
  const pagination = paginationSchema.parse(req.query);
  const status = typeof req.query.status === "string" ? req.query.status : "requested";
  const where = status === "all" ? {} : { status };

  const [total, rows] = await Promise.all([
    prisma.rescheduleRequest.count({ where }),
    prisma.rescheduleRequest.findMany({
      where,
      include: {
        booking: { include: { customer: true, court: true } },
        requestedCourt: true,
      },
      orderBy: { createdAt: "desc" },
      skip: (pagination.page - 1) * pagination.limit,
      take: pagination.limit,
    }),
  ]);

  res.json({
    data: rows.map((request) => ({
      id: request.id,
      status: request.status,
      requestedBy: request.requestedBy,
      reason: request.reason,
      createdAt: request.createdAt.toISOString(),
      decidedAt: request.decidedAt?.toISOString() ?? null,
      booking: {
        id: request.booking.id,
        code: request.booking.code,
        customerName: request.booking.customer.name,
        currentCourt: request.booking.court.name,
        currentStartAt: request.booking.startAt.toISOString(),
        status: request.booking.status,
      },
      requestedCourt: { id: request.requestedCourt.id, name: request.requestedCourt.name },
      requestedStartAt: request.requestedStartAt.toISOString(),
      requestedEndAt: request.requestedEndAt.toISOString(),
    })),
    meta: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / pagination.limit)),
    },
  });
});

reschedulesRouter.post("/reschedule-requests/:id/approve", requireRole("admin"), async (req, res) => {
  const booking = await approveReschedule(String(req.params.id), {
    id: req.auth!.user.id,
    name: req.auth!.user.name,
    ip: req.ip,
    userAgent: req.header("user-agent"),
  });
  res.json({
    data: booking
      ? {
          bookingId: booking.id,
          code: booking.code,
          status: booking.status,
          startAt: booking.startAt.toISOString(),
        }
      : null,
  });
});

reschedulesRouter.post("/reschedule-requests/:id/reject", requireRole("admin"), async (req, res) => {
  const body = rescheduleRejectSchema.parse(req.body);
  const request = await rejectReschedule(String(req.params.id), body.reason, {
    id: req.auth!.user.id,
    ip: req.ip,
    userAgent: req.header("user-agent"),
  });
  res.json({ data: { id: request.id, status: request.status } });
});
