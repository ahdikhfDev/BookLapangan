import { Router } from "express";
import { createRefundSchema, paginationSchema, refundActionSchema, type AdminRefund } from "@arenaku/shared";
import { prisma } from "../../lib/db.js";
import { requireRole } from "../../middleware/auth.js";
import { actOnRefund, createRefundRequest } from "../../services/payments.js";
import { maskName } from "../../services/serializers.js";

export const refundsRouter = Router();

refundsRouter.get("/refunds", requireRole("admin"), async (req, res) => {
  const pagination = paginationSchema.parse(req.query);
  const status = typeof req.query.status === "string" ? req.query.status : "";
  const where = status && status !== "all" ? { status } : {};

  const [total, rows] = await Promise.all([
    prisma.refund.count({ where }),
    prisma.refund.findMany({
      where,
      include: {
        payment: true,
        booking: { include: { customer: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (pagination.page - 1) * pagination.limit,
      take: pagination.limit,
    }),
  ]);

  const userIds = rows
    .flatMap((row) => [row.approvedByUserId, row.processedByUserId])
    .filter((value): value is string => Boolean(value));
  const users = userIds.length
    ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })
    : [];
  const userMap = new Map(users.map((user) => [user.id, user.name]));

  const data: AdminRefund[] = rows.map((refund) => ({
    id: refund.id,
    amount: refund.amount,
    reason: refund.reason,
    status: refund.status as never,
    requestedBy: refund.requestedBy,
    createdAt: refund.createdAt.toISOString(),
    processedAt: refund.processedAt?.toISOString() ?? null,
    notes: refund.notes,
    bookingId: refund.bookingId,
    bookingCode: refund.booking.code,
    customerName: maskName(refund.booking.customer.name),
    paymentId: refund.paymentId,
    paymentAmount: refund.payment.amount,
    paymentMethod: refund.payment.method,
    approvedBy: refund.approvedByUserId
      ? (userMap.get(refund.approvedByUserId) ?? null)
      : null,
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

refundsRouter.post("/payments/:id/refunds", requireRole("admin"), async (req, res) => {
  const body = createRefundSchema.parse(req.body);
  const refund = await createRefundRequest({
    paymentId: String(req.params.id),
    amount: body.amount,
    reason: body.reason,
    requestedBy: "admin",
    actorUserId: req.auth!.user.id,
  });
  res.status(201).json({
    data: {
      id: refund.id,
      status: refund.status,
      amount: refund.amount,
      paymentId: refund.paymentId,
    },
  });
});

refundsRouter.patch("/refunds/:id", requireRole("admin"), async (req, res) => {
  const body = refundActionSchema.parse(req.body);
  const refund = await actOnRefund({
    refundId: String(req.params.id),
    action: body.action,
    note: "note" in body ? body.note : undefined,
    providerRefundId: "providerRefundId" in body ? body.providerRefundId : undefined,
    actorUserId: req.auth!.user.id,
    ip: req.ip,
    userAgent: req.header("user-agent"),
  });
  res.json({ data: refund });
});
