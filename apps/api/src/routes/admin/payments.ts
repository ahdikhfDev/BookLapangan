import { Router } from "express";
import { AppError, formatIDR, paginationSchema, PAYMENT_STATUSES, type AdminPayment } from "@arenaku/shared";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/db.js";
import { requireRole } from "../../middleware/auth.js";
import { maskName } from "../../services/serializers.js";
import { reconcileSinglePayment } from "../../services/payments.js";

export const paymentsRouter = Router();

function serializePaymentRow(row: {
  id: string;
  bookingId: string;
  provider: string;
  providerOrderId: string | null;
  providerTransactionId: string | null;
  attempt: number;
  amount: number;
  status: string;
  method: string | null;
  isOrphan: boolean;
  isDuplicate: boolean;
  needsReview: boolean;
  paidAt: Date | null;
  createdAt: Date;
  booking: { code: string; customer: { name: string } };
  refunds: Array<{
    id: string;
    amount: number;
    status: string;
    reason: string;
    requestedBy: string;
    createdAt: Date;
    processedAt: Date | null;
    notes: string | null;
  }>;
}): AdminPayment {
  return {
    id: row.id,
    bookingId: row.bookingId,
    bookingCode: row.booking.code,
    customerName: maskName(row.booking.customer.name),
    provider: row.provider,
    providerOrderId: row.providerOrderId,
    providerTransactionId: row.providerTransactionId,
    attempt: row.attempt,
    amount: row.amount,
    status: row.status as never,
    method: row.method,
    isOrphan: row.isOrphan,
    isDuplicate: row.isDuplicate,
    needsReview: row.needsReview,
    paidAt: row.paidAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    refunds: row.refunds.map((refund) => ({
      id: refund.id,
      amount: refund.amount,
      status: refund.status as never,
      reason: refund.reason,
      requestedBy: refund.requestedBy,
      createdAt: refund.createdAt.toISOString(),
      processedAt: refund.processedAt?.toISOString() ?? null,
      notes: refund.notes,
    })),
  };
}

paymentsRouter.get("/payments", requireRole("admin"), async (req, res) => {
  const pagination = paginationSchema.parse(req.query);
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const from = typeof req.query.from === "string" ? req.query.from : undefined;
  const to = typeof req.query.to === "string" ? req.query.to : undefined;
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const reviewOnly = req.query.filter === "review";

  const where: Prisma.PaymentWhereInput = {};
  if (status && PAYMENT_STATUSES.includes(status as never)) where.status = status;
  if (reviewOnly) {
    where.OR = [{ needsReview: true }, { isOrphan: true }, { isDuplicate: true }];
  }
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(`${from}T00:00:00.000Z`);
    if (to) where.createdAt.lte = new Date(`${to}T23:59:59.999Z`);
  }
  if (q.length >= 2) {
    const search: Prisma.PaymentWhereInput = {
      OR: [
        { providerOrderId: { contains: q.toUpperCase() } },
        { booking: { code: { contains: q.toUpperCase() } } },
        { booking: { customer: { name: { contains: q } } } },
      ],
    };
    if (reviewOnly) {
      where.AND = [{ OR: where.OR }, search];
      delete where.OR;
    } else {
      Object.assign(where, search);
    }
  }

  const [total, rows] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      include: {
        booking: { include: { customer: true } },
        refunds: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
      skip: (pagination.page - 1) * pagination.limit,
      take: pagination.limit,
    }),
  ]);

  res.json({
    data: rows.map(serializePaymentRow),
    meta: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / pagination.limit)),
    },
  });
});

paymentsRouter.get("/payments/:id", requireRole("admin"), async (req, res) => {
  const payment = await prisma.payment.findUnique({
    where: { id: String(req.params.id) },
    include: {
      booking: { include: { customer: true, court: true } },
      refunds: { orderBy: { createdAt: "desc" } },
      events: { orderBy: { createdAt: "desc" }, take: 50 },
    },
  });
  if (!payment) throw new AppError("PAYMENT_NOT_FOUND");

  res.json({
    data: {
      ...serializePaymentRow(payment),
      amountFormatted: formatIDR(payment.amount),
      rawPayload: payment.rawPayload,
      booking: {
        id: payment.booking.id,
        code: payment.booking.code,
        courtName: payment.booking.court.name,
        customerName: payment.booking.customer.name,
        startAt: payment.booking.startAt.toISOString(),
      },
      events: payment.events.map((event) => ({
        id: event.id,
        eventType: event.eventType,
        providerEventId: event.providerEventId,
        processedAt: event.processedAt?.toISOString() ?? null,
        createdAt: event.createdAt.toISOString(),
      })),
    },
  });
});

paymentsRouter.post("/payments/:id/reconcile", requireRole("admin"), async (req, res) => {
  const result = await reconcileSinglePayment(String(req.params.id));
  res.json({ data: result });
});
