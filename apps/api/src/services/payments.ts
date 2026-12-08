import {
  AppError,
  computeDeposit,
  type PaymentStatus,
  type RefundStatus,
} from "@arenaku/shared";
import { Prisma } from "@prisma/client";
import { prisma, withTransaction, type Tx } from "../lib/db.js";
import { newId } from "../lib/ids.js";
import { env } from "../env.js";
import { logger } from "../lib/logger.js";
import { audit } from "./audit.js";
import { enqueueNotification } from "./notifications.js";
import {
  createSnapTransaction,
  getTransactionStatus,
  isMidtransMock,
  parseAmount,
  verifyMidtransSignature,
  type MidtransStatus,
} from "../integrations/midtrans.js";

const ONLINE_PAYMENT_ATTEMPTS = 3;

export function orderIdFor(code: string, attempt: number): string {
  return `ARK-${code}-${attempt}`;
}

export async function createSnapForPayment(paymentId: string) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: {
      booking: {
        include: { customer: true, court: true, venue: true },
      },
    },
  });
  if (!payment) throw new AppError("PAYMENT_NOT_FOUND");
  if (payment.status !== "pending") return payment;
  if (!payment.providerOrderId) throw new AppError("PAYMENT_NOT_FOUND");

  const booking = payment.booking;
  if (booking.status !== "pending_payment") return payment;
  const expiresAt = booking.holdUntil ?? new Date(Date.now() + 15 * 60 * 1000);
  if (expiresAt.getTime() <= Date.now()) {
    throw new AppError("BOOKING_EXPIRED");
  }

  const finishUrl = `${env.APP_BASE_URL.replace(/\/$/, "")}/booking/${booking.code}`;
  const itemName = `DP ${booking.court.name} - ${new Date(booking.startAt).toLocaleString("id-ID", {
    timeZone: booking.venue.timezone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })}`;

  try {
    const result = await createSnapTransaction({
      orderId: payment.providerOrderId,
      amount: payment.amount,
      itemName,
      customer: {
        name: booking.customer.name,
        phone: booking.customer.phone,
        email: booking.customer.email,
      },
      finishUrl,
      expiresMinutes: Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 60_000)),
    });

    return await prisma.payment.update({
      where: { id: payment.id },
      data: {
        snapToken: result.token,
        snapRedirectUrl: result.redirectUrl,
        expiresAt,
        rawPayload: JSON.stringify(result.raw).slice(0, 20_000),
      },
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error({ err: error, paymentId }, "failed to create snap transaction");
    throw new AppError("PAYMENT_PROVIDER_UNAVAILABLE");
  }
}

/**
 * Used by the payment page: reuse the current pending attempt when possible,
 * otherwise create a new attempt (maximum three).
 */
export async function preparePayment(code: string) {
  const booking = await prisma.booking.findUnique({
    where: { code },
    include: {
      customer: true,
      court: true,
      venue: true,
      payments: { orderBy: { attempt: "desc" } },
    },
  });
  if (!booking) throw new AppError("BOOKING_NOT_FOUND");
  if (booking.status === "expired") throw new AppError("BOOKING_EXPIRED");
  if (booking.status === "cancelled") throw new AppError("BOOKING_NOT_CANCELLABLE");
  if (booking.depositAmount <= 0) return { booking, payment: null };
  if (booking.status !== "pending_payment") {
    return { booking, payment: booking.payments[0] ?? null };
  }
  if (booking.holdUntil && booking.holdUntil.getTime() <= Date.now()) {
    throw new AppError("BOOKING_EXPIRED");
  }

  const pending = booking.payments.find((payment) => payment.status === "pending");
  if (pending?.snapRedirectUrl) return { booking, payment: pending };

  if (pending) {
    const updated = await createSnapForPayment(pending.id);
    return { booking, payment: updated };
  }

  const lastAttempt = booking.payments[0]?.attempt ?? 0;
  if (lastAttempt >= ONLINE_PAYMENT_ATTEMPTS) {
    throw new AppError("PAYMENT_PROVIDER_UNAVAILABLE", {
      message: "Batas percobaan pembayaran tercapai. Hubungi venue lewat WhatsApp.",
    });
  }
  const attempt = lastAttempt + 1;
  const payment = await prisma.payment.create({
    data: {
      id: newId(),
      bookingId: booking.id,
      provider: "midtrans",
      providerOrderId: orderIdFor(booking.code, attempt),
      attempt,
      amount: booking.depositAmount,
      status: "pending",
      expiresAt: booking.holdUntil,
    },
  });
  const updated = await createSnapForPayment(payment.id);
  return { booking, payment: updated };
}

type ApplyResult = {
  duplicateEvent?: boolean;
  confirmed?: boolean;
  orphan?: boolean;
  duplicate?: boolean;
  needsReview?: boolean;
};

async function ensureRefund(
  tx: Tx,
  input: {
    paymentId: string;
    bookingId: string;
    amount: number;
    reason: string;
    requestedBy: string;
  },
): Promise<void> {
  const existing = await tx.refund.findMany({
    where: {
      paymentId: input.paymentId,
      status: { in: ["requested", "approved", "processed"] },
    },
    select: { amount: true },
  });
  const already = existing.reduce((sum, refund) => sum + refund.amount, 0);
  if (already >= input.amount) return;
  await tx.refund.create({
    data: {
      id: newId(),
      paymentId: input.paymentId,
      bookingId: input.bookingId,
      amount: Math.max(0, input.amount - already),
      reason: input.reason,
      status: "requested",
      requestedBy: input.requestedBy,
    },
  });
}

async function applyStatusEvent(
  paymentId: string,
  status: PaymentStatus,
  meta: {
    eventId: string;
    eventType: string;
    method?: string | null;
    transactionId?: string | null;
    rawPayload?: string | null;
    paidAt?: Date | null;
    needsReview?: boolean;
  },
): Promise<ApplyResult> {
  const existingEvent = await prisma.paymentEvent.findUnique({
    where: { providerEventId: meta.eventId },
    select: { id: true },
  });
  if (existingEvent) return { duplicateEvent: true };

  let confirmed = false;
  let confirmedBookingId: string | null = null;
  let orphan = false;
  let duplicate = false;
  let needsReview = false;

  try {
    await withTransaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { booking: true },
      });
      if (!payment?.providerOrderId) throw new AppError("PAYMENT_NOT_FOUND");

      await tx.paymentEvent.create({
        data: {
          id: newId(),
          paymentId: payment.id,
          providerOrderId: payment.providerOrderId,
          providerEventId: meta.eventId,
          eventType: meta.eventType,
          payload: meta.rawPayload?.slice(0, 20_000) ?? "{}",
          processedAt: new Date(),
        },
      });

      if (status === "paid") {
        const otherPaid = await tx.payment.count({
          where: {
            bookingId: payment.bookingId,
            status: "paid",
            id: { not: payment.id },
          },
        });

        const paidAt = meta.paidAt ?? new Date();
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: "paid",
            method: meta.method ?? payment.method,
            providerTransactionId: meta.transactionId ?? payment.providerTransactionId,
            paidAt,
            rawPayload: meta.rawPayload?.slice(0, 20_000) ?? payment.rawPayload,
            needsReview: payment.needsReview || Boolean(meta.needsReview),
          },
        });

        if (otherPaid > 0) {
          duplicate = true;
          await tx.payment.update({ where: { id: payment.id }, data: { isDuplicate: true } });
          await ensureRefund(tx, {
            paymentId: payment.id,
            bookingId: payment.bookingId,
            amount: payment.amount,
            reason: "Pembayaran ganda",
            requestedBy: "system",
          });
          await audit(
            {
              action: "payment.duplicate",
              entityType: "payment",
              entityId: payment.id,
              after: { amount: payment.amount },
            },
            tx,
          );
        } else if (["expired", "cancelled", "no_show"].includes(payment.booking.status)) {
          orphan = true;
          await tx.payment.update({ where: { id: payment.id }, data: { isOrphan: true } });
          await ensureRefund(tx, {
            paymentId: payment.id,
            bookingId: payment.bookingId,
            amount: payment.amount,
            reason: "Pembayaran setelah booking tidak aktif",
            requestedBy: "system",
          });
          await audit(
            {
              action: "payment.orphan",
              entityType: "payment",
              entityId: payment.id,
              after: { amount: payment.amount, bookingStatus: payment.booking.status },
            },
            tx,
          );
        } else if (payment.booking.status === "pending_payment") {
          confirmed = true;
          confirmedBookingId = payment.bookingId;
          await tx.booking.update({
            where: { id: payment.bookingId },
            data: {
              status: "confirmed",
              confirmedAt: new Date(),
              paidAmount: { increment: payment.amount },
            },
          });
          await audit(
            {
              action: "booking.confirmed",
              entityType: "booking",
              entityId: payment.bookingId,
              before: { status: "pending_payment" },
              after: { status: "confirmed", paymentId: payment.id, amount: payment.amount },
            },
            tx,
          );
        } else {
          // Booking already confirmed/completed: an extra online DP is a duplicate.
          duplicate = true;
          await tx.payment.update({ where: { id: payment.id }, data: { isDuplicate: true } });
          await ensureRefund(tx, {
            paymentId: payment.id,
            bookingId: payment.bookingId,
            amount: payment.amount,
            reason: "Pembayaran ganda",
            requestedBy: "system",
          });
        }
      } else if (status === "pending") {
        needsReview = Boolean(meta.needsReview);
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: "pending",
            needsReview: payment.needsReview || needsReview,
            rawPayload: meta.rawPayload?.slice(0, 20_000) ?? payment.rawPayload,
            providerTransactionId: meta.transactionId ?? payment.providerTransactionId,
          },
        });
      } else if (payment.status !== "paid") {
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status,
            rawPayload: meta.rawPayload?.slice(0, 20_000) ?? payment.rawPayload,
            providerTransactionId: meta.transactionId ?? payment.providerTransactionId,
          },
        });
      }
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { duplicateEvent: true };
    }
    throw error;
  }

  if (confirmed && confirmedBookingId) {
    await enqueueNotification({
      bookingId: confirmedBookingId,
      template: "booking_confirmed",
    }).catch(() => undefined);
  }

  return { confirmed, orphan, duplicate, needsReview };
}

function mapMidtransStatus(status: MidtransStatus): {
  target: PaymentStatus;
  needsReview: boolean;
} {
  const transaction = status.transaction_status;
  const fraud = status.fraud_status;
  if (transaction === "capture") {
    if (fraud === "accept") return { target: "paid", needsReview: false };
    if (fraud === "challenge") return { target: "pending", needsReview: true };
    return { target: "failed", needsReview: false };
  }
  switch (transaction) {
    case "settlement":
      return { target: "paid", needsReview: false };
    case "pending":
      return { target: "pending", needsReview: false };
    case "deny":
    case "cancel":
    case "failure":
      return { target: "failed", needsReview: false };
    case "expire":
      return { target: "expired", needsReview: false };
    case "refund":
      return { target: "refunded", needsReview: false };
    case "partial_refund":
      return { target: "partially_refunded", needsReview: false };
    default:
      return { target: "pending", needsReview: true };
  }
}

export async function processMidtransNotification(payload: Record<string, unknown>) {
  const orderId = String(payload.order_id ?? "");
  const statusCode = String(payload.status_code ?? "");
  const grossAmount = String(payload.gross_amount ?? "");
  const signature = String(payload.signature_key ?? "");

  if (
    !orderId ||
    !statusCode ||
    !grossAmount ||
    !signature ||
    !verifyMidtransSignature({
      orderId,
      statusCode,
      grossAmount,
      signatureKey: signature,
    })
  ) {
    throw new AppError("UNAUTHORIZED", { message: "Signature webhook tidak valid." });
  }

  const payment = await prisma.payment.findUnique({ where: { providerOrderId: orderId } });
  if (!payment) {
    logger.warn({ orderId }, "midtrans webhook unknown order");
    throw new AppError("PAYMENT_NOT_FOUND", { message: "Transaksi tidak dikenal." });
  }

  if (parseAmount(grossAmount) !== payment.amount) {
    await prisma.payment.update({ where: { id: payment.id }, data: { needsReview: true } });
    await audit({
      action: "payment.amount_mismatch",
      entityType: "payment",
      entityId: payment.id,
      after: { expected: payment.amount, received: parseAmount(grossAmount), orderId },
    });
    return { status: "amount_mismatch" as const };
  }

  const mapped = mapMidtransStatus(payload as unknown as MidtransStatus);
  const eventId = [
    String(payload.transaction_id ?? orderId),
    String(payload.transaction_status ?? ""),
    statusCode,
    String(payload.fraud_status ?? ""),
  ].join(":");

  const result = await applyStatusEvent(payment.id, mapped.target, {
    eventId,
    eventType: "midtrans.notification",
    method: payload.payment_type ? String(payload.payment_type) : null,
    transactionId: payload.transaction_id ? String(payload.transaction_id) : null,
    rawPayload: JSON.stringify(payload),
    paidAt: payload.settlement_time
      ? new Date(String(payload.settlement_time).replace(" ", "T") + "+07:00")
      : new Date(),
    needsReview: mapped.needsReview,
  });

  return { status: "ok" as const, ...result };
}

export async function reconcilePendingPayments(now = new Date()): Promise<number> {
  if (isMidtransMock()) return 0;
  const cutoff = new Date(now.getTime() - 10 * 60 * 1000);
  const payments = await prisma.payment.findMany({
    where: {
      status: "pending",
      provider: "midtrans",
      providerOrderId: { not: null },
      createdAt: { lt: cutoff },
    },
    take: 20,
  });

  let changed = 0;
  for (const payment of payments) {
    try {
      const status = await getTransactionStatus(payment.providerOrderId as string);
      if (!status) continue;
      if (parseAmount(status.gross_amount ?? "0") !== payment.amount) {
        await prisma.payment.update({ where: { id: payment.id }, data: { needsReview: true } });
        continue;
      }
      const mapped = mapMidtransStatus(status);
      const eventId = `reconcile:${status.transaction_id ?? payment.providerOrderId}:${status.transaction_status}:${status.status_code ?? ""}`;
      const result = await applyStatusEvent(payment.id, mapped.target, {
        eventId,
        eventType: "midtrans.reconcile",
        method: status.payment_type ?? null,
        transactionId: status.transaction_id ?? null,
        rawPayload: JSON.stringify(status),
        paidAt: status.settlement_time
          ? new Date(`${status.settlement_time.replace(" ", "T")}+07:00`)
          : new Date(),
        needsReview: mapped.needsReview,
      });
      if (!result.duplicateEvent) changed += 1;
    } catch (error) {
      logger.warn({ err: error, paymentId: payment.id }, "midtrans reconciliation failed");
    }
  }
  return changed;
}

export async function reconcileSinglePayment(paymentId: string) {
  if (isMidtransMock()) {
    throw new AppError("FORBIDDEN", {
      message: "Rekonsiliasi Midtrans tidak tersedia di mode demo.",
    });
  }
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment?.providerOrderId) throw new AppError("PAYMENT_NOT_FOUND");
  const status = await getTransactionStatus(payment.providerOrderId);
  if (!status) throw new AppError("PAYMENT_NOT_FOUND", { message: "Transaksi tidak ditemukan." });
  if (parseAmount(status.gross_amount ?? "0") !== payment.amount) {
    await prisma.payment.update({ where: { id: payment.id }, data: { needsReview: true } });
    throw new AppError("PAYMENT_AMOUNT_MISMATCH");
  }
  const mapped = mapMidtransStatus(status);
  const result = await applyStatusEvent(payment.id, mapped.target, {
    eventId: `manual-reconcile:${status.transaction_id ?? payment.providerOrderId}:${status.transaction_status}:${Date.now()}`,
    eventType: "midtrans.reconcile",
    method: status.payment_type ?? null,
    transactionId: status.transaction_id ?? null,
    rawPayload: JSON.stringify(status),
    paidAt: status.settlement_time
      ? new Date(`${status.settlement_time.replace(" ", "T")}+07:00`)
      : new Date(),
    needsReview: mapped.needsReview,
  });
  return result;
}

export async function settleMockPayment(code: string) {
  if (!isMidtransMock()) {
    throw new AppError("FORBIDDEN", { message: "Simulasi pembayaran hanya tersedia di mode demo." });
  }
  const payment = await prisma.payment.findFirst({
    where: {
      booking: { code },
      provider: "midtrans",
      status: { in: ["pending", "failed", "expired"] },
    },
    orderBy: { attempt: "desc" },
    include: { booking: true },
  });
  if (!payment) throw new AppError("PAYMENT_NOT_FOUND");
  if (payment.booking.status !== "pending_payment") {
    throw new AppError("BOOKING_NOT_CANCELLABLE", {
      message: "Simulasi pembayaran hanya untuk booking yang menunggu DP.",
    });
  }
  if (payment.booking.holdUntil && payment.booking.holdUntil.getTime() <= Date.now()) {
    throw new AppError("BOOKING_EXPIRED");
  }

  const result = await applyStatusEvent(payment.id, "paid", {
    eventId: `mock:${payment.id}:${Date.now()}`,
    eventType: "midtrans.mock",
    method: "qris",
    transactionId: `mock-${payment.id}`,
    rawPayload: JSON.stringify({ mock: true, order_id: payment.providerOrderId }),
    paidAt: new Date(),
  });
  return result;
}

// ── Manual payments ────────────────────────────────────────────────────────

export async function recordManualPayment(input: {
  bookingId: string;
  type: "deposit" | "settlement";
  method: string;
  amount: number;
  reference?: string | null;
  note?: string | null;
  overpaid?: boolean;
  overpaidReason?: string;
  actorUserId: string;
  actorName: string;
  ip?: string | null;
  userAgent?: string | null;
}) {
  let confirmedNow = false;

  const result = await withTransaction(async (tx) => {
    const booking = await tx.booking.findUnique({
      where: { id: input.bookingId },
      include: { payments: true },
    });
    if (!booking) throw new AppError("BOOKING_NOT_FOUND");
    if (["cancelled", "expired"].includes(booking.status)) {
      throw new AppError("BOOKING_NOT_CANCELLABLE", {
        message: "Tidak bisa mencatat pembayaran pada booking yang sudah tidak aktif.",
      });
    }

    const recent = booking.payments.find(
      (payment) =>
        payment.provider === "manual" &&
        payment.amount === input.amount &&
        (payment.method ?? "") === input.method &&
        (payment.providerTransactionId ?? "") === (input.reference ?? "") &&
        Date.now() - payment.createdAt.getTime() < 60_000,
    );
    if (recent) return { payment: recent, booking, duplicate: true, confirmed: false };

    const remaining = Math.max(0, booking.totalPrice - booking.paidAmount);
    if (input.amount > remaining && !input.overpaid) {
      throw new AppError("VALIDATION_ERROR", {
        message: `Nominal melebihi sisa tagihan (${remaining}). Centang kelebihan bayar jika memang disengaja.`,
        details: [{ field: "amount", message: "Melebihi sisa tagihan" }],
      });
    }
    if (input.overpaid && !input.overpaidReason) {
      throw new AppError("VALIDATION_ERROR", {
        message: "Alasan kelebihan bayar wajib diisi.",
        details: [{ field: "overpaidReason", message: "Wajib diisi" }],
      });
    }

    const payment = await tx.payment.create({
      data: {
        id: newId(),
        bookingId: booking.id,
        provider: "manual",
        attempt: 1,
        amount: input.amount,
        status: "paid",
        method: input.method,
        providerTransactionId: input.reference ?? null,
        paidAt: new Date(),
        needsReview: Boolean(input.overpaid),
      },
    });

    let status = booking.status;
    if (booking.status === "pending_payment") {
      status = "confirmed";
      confirmedNow = true;
    }

    await tx.booking.update({
      where: { id: booking.id },
      data: {
        paidAmount: { increment: input.amount },
        status,
        ...(status === "confirmed" && booking.status === "pending_payment"
          ? { confirmedAt: new Date() }
          : {}),
        notes: input.note
          ? `${booking.notes ? `${booking.notes}\n` : ""}${input.note}`.slice(0, 500)
          : booking.notes,
      },
    });

    await audit(
      {
        actorUserId: input.actorUserId,
        action: "payment.manual",
        entityType: "payment",
        entityId: payment.id,
        before: { paidAmount: booking.paidAmount, status: booking.status },
        after: {
          amount: input.amount,
          method: input.method,
          paidAmount: booking.paidAmount + input.amount,
          status,
          overpaid: Boolean(input.overpaid),
        },
        ip: input.ip,
        userAgent: input.userAgent,
      },
      tx,
    );

    return { payment, booking, duplicate: false, confirmed: confirmedNow };
  });

  if (confirmedNow) {
    await enqueueNotification({ bookingId: input.bookingId, template: "booking_confirmed" });
  }
  return result;
}

// ── Refunds ────────────────────────────────────────────────────────────────

export async function createRefundRequest(input: {
  paymentId: string;
  amount: number;
  reason: string;
  requestedBy: string;
  actorUserId?: string | null;
}) {
  return withTransaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id: input.paymentId } });
    if (!payment) throw new AppError("PAYMENT_NOT_FOUND");
    if (payment.status !== "paid") {
      throw new AppError("VALIDATION_ERROR", {
        message: "Refund hanya untuk pembayaran yang sudah lunas.",
      });
    }
    const existing = await tx.refund.findMany({
      where: { paymentId: payment.id, status: { in: ["requested", "approved", "processed"] } },
      select: { amount: true },
    });
    const used = existing.reduce((sum, refund) => sum + refund.amount, 0);
    if (used + input.amount > payment.amount) {
      throw new AppError("REFUND_EXCEEDS_PAYMENT", {
        message: `Sisa yang bisa direfund: ${payment.amount - used}.`,
      });
    }
    const refund = await tx.refund.create({
      data: {
        id: newId(),
        paymentId: payment.id,
        bookingId: payment.bookingId,
        amount: input.amount,
        reason: input.reason,
        status: "requested",
        requestedBy: input.requestedBy,
        approvedByUserId: null,
      },
    });
    await audit(
      {
        actorUserId: input.actorUserId ?? null,
        action: "refund.request",
        entityType: "refund",
        entityId: refund.id,
        after: { amount: input.amount, paymentId: payment.id },
      },
      tx,
    );
    return refund;
  });
}

/** Creates full-refund requests for every paid payment of a booking. */
export async function createCancellationRefunds(
  tx: Tx,
  bookingId: string,
  reason: string,
  requestedBy: string,
): Promise<number> {
  const payments = await tx.payment.findMany({
    where: { bookingId, status: "paid" },
  });
  let created = 0;
  for (const payment of payments) {
    const existing = await tx.refund.findMany({
      where: {
        paymentId: payment.id,
        status: { in: ["requested", "approved", "processed"] },
      },
      select: { amount: true },
    });
    const used = existing.reduce((sum, refund) => sum + refund.amount, 0);
    if (used >= payment.amount) continue;
    await tx.refund.create({
      data: {
        id: newId(),
        paymentId: payment.id,
        bookingId,
        amount: payment.amount - used,
        reason,
        status: "requested",
        requestedBy,
      },
    });
    created += 1;
  }
  return created;
}

export async function actOnRefund(input: {
  refundId: string;
  action: "approve" | "reject" | "process";
  note?: string;
  providerRefundId?: string;
  actorUserId: string;
  ip?: string | null;
  userAgent?: string | null;
}) {
  return withTransaction(async (tx) => {
    const refund = await tx.refund.findUnique({ where: { id: input.refundId } });
    if (!refund) throw new AppError("PAYMENT_NOT_FOUND", { message: "Refund tidak ditemukan." });

    if (input.action === "approve") {
      if (refund.status !== "requested") {
        throw new AppError("VALIDATION_ERROR", { message: "Refund tidak dalam status diminta." });
      }
      const updated = await tx.refund.update({
        where: { id: refund.id },
        data: {
          status: "approved",
          approvedByUserId: input.actorUserId,
          decidedAt: new Date(),
          notes: input.note ?? refund.notes,
        },
      });
      await audit(
        {
          actorUserId: input.actorUserId,
          action: "refund.approve",
          entityType: "refund",
          entityId: refund.id,
          before: { status: refund.status },
          after: { status: updated.status },
          ip: input.ip,
          userAgent: input.userAgent,
        },
        tx,
      );
      return updated;
    }

    if (input.action === "reject") {
      if (!["requested", "approved"].includes(refund.status)) {
        throw new AppError("VALIDATION_ERROR", { message: "Refund tidak bisa ditolak." });
      }
      const updated = await tx.refund.update({
        where: { id: refund.id },
        data: {
          status: "rejected",
          decidedAt: new Date(),
          notes: input.note ?? refund.notes,
          approvedByUserId: input.actorUserId,
        },
      });
      await audit(
        {
          actorUserId: input.actorUserId,
          action: "refund.reject",
          entityType: "refund",
          entityId: refund.id,
          before: { status: refund.status },
          after: { status: updated.status, note: input.note },
          ip: input.ip,
          userAgent: input.userAgent,
        },
        tx,
      );
      return updated;
    }

    if (refund.status !== "approved") {
      throw new AppError("VALIDATION_ERROR", {
        message: "Refund harus disetujui sebelum ditandai diproses.",
      });
    }
    if (!input.providerRefundId) {
      throw new AppError("VALIDATION_ERROR", {
        message: "Nomor referensi transfer wajib diisi.",
        details: [{ field: "providerRefundId", message: "Wajib diisi" }],
      });
    }

    const payment = await tx.payment.findUnique({ where: { id: refund.paymentId } });
    if (!payment) throw new AppError("PAYMENT_NOT_FOUND");

    const updated = await tx.refund.update({
      where: { id: refund.id },
      data: {
        status: "processed",
        processedByUserId: input.actorUserId,
        providerRefundId: input.providerRefundId,
        processedAt: new Date(),
        notes: input.note ?? refund.notes,
      },
    });

    const processed = await tx.refund.aggregate({
      where: { paymentId: payment.id, status: "processed" },
      _sum: { amount: true },
    });
    const processedAmount = processed._sum.amount ?? 0;
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: processedAmount >= payment.amount ? "refunded" : "partially_refunded",
      },
    });

    await audit(
      {
        actorUserId: input.actorUserId,
        action: "refund.process",
        entityType: "refund",
        entityId: refund.id,
        before: { status: refund.status },
        after: {
          status: updated.status,
          providerRefundId: input.providerRefundId,
          processedAmount,
        },
        ip: input.ip,
        userAgent: input.userAgent,
      },
      tx,
    );
    return updated;
  });
}

export interface RefundEligibility {
  eligible: boolean;
  reason: string;
}

export function refundEligibility(
  startAt: Date,
  cutoffHours: number,
  now = new Date(),
): RefundEligibility {
  const hours = (startAt.getTime() - now.getTime()) / (60 * 60 * 1000);
  return {
    eligible: hours >= cutoffHours,
    reason:
      hours >= cutoffHours
        ? `Masih ${Math.floor(hours)} jam sebelum jadwal.`
        : `Kurang dari ${cutoffHours} jam sebelum jadwal.`,
  };
}

export function depositFor(total: number, percent: number) {
  return computeDeposit(total, percent);
}

export type { RefundStatus };
