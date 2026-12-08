import type { Prisma } from "@prisma/client";
import {
  maskPhone,
  outstandingAmount,
  type AdminBookingDetail,
  type AdminBookingSummary,
  type AdminNotification,
  type PublicBooking,
  type RefundSummary,
} from "@arenaku/shared";
import type { Venue } from "@prisma/client";

export function maskName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0] ?? name;
  return `${parts[0]} ${(parts[parts.length - 1]?.[0] ?? "").toUpperCase()}.`;
}

export const publicBookingInclude = {
  court: true,
  customer: true,
  payments: { orderBy: { attempt: "asc" } },
  refunds: { orderBy: { createdAt: "desc" } },
  rescheduleRequests: {
    orderBy: { createdAt: "desc" },
    include: { requestedCourt: true },
    take: 3,
  },
} satisfies Prisma.BookingInclude;

export type PublicBookingPayload = Prisma.BookingGetPayload<{
  include: typeof publicBookingInclude;
}>;

function serializePayment(
  payment: PublicBookingPayload["payments"][number],
): PublicBooking["payments"][number] {
  return {
    id: payment.id,
    status: payment.status as never,
    amount: payment.amount,
    provider: payment.provider as never,
    method: payment.method,
    snapRedirectUrl: payment.snapRedirectUrl,
    expiresAt: payment.expiresAt?.toISOString() ?? null,
    paidAt: payment.paidAt?.toISOString() ?? null,
    isOrphan: payment.isOrphan,
    isDuplicate: payment.isDuplicate,
    needsReview: payment.needsReview,
  };
}

function serializeRefund(refund: PublicBookingPayload["refunds"][number]): RefundSummary {
  return {
    id: refund.id,
    amount: refund.amount,
    status: refund.status as never,
    reason: refund.reason,
    requestedBy: refund.requestedBy,
    createdAt: refund.createdAt.toISOString(),
    processedAt: refund.processedAt?.toISOString() ?? null,
    notes: refund.notes,
  };
}

export function serializePublicBooking(
  booking: PublicBookingPayload,
  venue: Venue,
  now = new Date(),
): PublicBooking {
  const cutoff = booking.startAt.getTime() - venue.cancelCutoffHours * 60 * 60 * 1000;
  const cancellable =
    ["pending_payment", "confirmed"].includes(booking.status) &&
    booking.startAt.getTime() > now.getTime();
  const refundEligible = now.getTime() <= cutoff;
  const activeRequest = booking.rescheduleRequests.find((request) => request.status === "requested");
  const hasApproved = booking.rescheduleRequests.some((request) => request.status === "approved");
  const reschedulable =
    booking.status === "confirmed" &&
    booking.startAt.getTime() > now.getTime() &&
    (booking.startAt.getTime() - now.getTime()) / 3_600_000 >= venue.cancelCutoffHours &&
    !activeRequest &&
    !hasApproved;

  return {
    code: booking.code,
    status: booking.status as never,
    source: booking.source as never,
    court: { id: booking.court.id, name: booking.court.name },
    startAt: booking.startAt.toISOString(),
    endAt: booking.endAt.toISOString(),
    holdUntil: booking.holdUntil?.toISOString() ?? null,
    totalPrice: booking.totalPrice,
    depositAmount: booking.depositAmount,
    paidAmount: booking.paidAmount,
    remainingAmount: outstandingAmount(
      booking.status,
      booking.totalPrice,
      booking.depositAmount,
      booking.paidAmount,
    ),
    customer: {
      name: booking.customer.name,
      maskedName: maskName(booking.customer.name),
      phone: booking.customer.phone,
      email: booking.customer.email,
    },
    waConsent: Boolean(booking.customer.waConsentAt) && !booking.customer.waOptOutAt,
    createdAt: booking.createdAt.toISOString(),
    confirmedAt: booking.confirmedAt?.toISOString() ?? null,
    cancelledAt: booking.cancelledAt?.toISOString() ?? null,
    cancelReason: booking.cancelReason,
    payments: booking.payments.map(serializePayment),
    refunds: booking.refunds.map(serializeRefund),
    rescheduleRequest: activeRequest
      ? {
          id: activeRequest.id,
          status: activeRequest.status as never,
          requestedCourtName: activeRequest.requestedCourt.name,
          requestedStartAt: activeRequest.requestedStartAt.toISOString(),
          requestedEndAt: activeRequest.requestedEndAt.toISOString(),
          createdAt: activeRequest.createdAt.toISOString(),
        }
      : null,
    policy: {
      cancellable,
      reschedulable,
      cancelCutoffHours: venue.cancelCutoffHours,
      refundEligible,
    },
  };
}

export const adminBookingSummaryInclude = {
  court: true,
  customer: true,
} satisfies Prisma.BookingInclude;

export type AdminBookingSummaryPayload = Prisma.BookingGetPayload<{
  include: typeof adminBookingSummaryInclude;
}>;

export function serializeAdminBookingSummary(
  booking: AdminBookingSummaryPayload,
  options: { revealPhone?: boolean } = {},
): AdminBookingSummary {
  return {
    id: booking.id,
    code: booking.code,
    courtId: booking.courtId,
    courtName: booking.court.name,
    customerName: maskName(booking.customer.name),
    customerPhone: options.revealPhone ? booking.customer.phone : maskPhone(booking.customer.phone),
    status: booking.status as never,
    source: booking.source as never,
    startAt: booking.startAt.toISOString(),
    endAt: booking.endAt.toISOString(),
    totalPrice: booking.totalPrice,
    paidAmount: booking.paidAmount,
    remainingAmount: outstandingAmount(
      booking.status,
      booking.totalPrice,
      booking.depositAmount,
      booking.paidAmount,
    ),
    holdUntil: booking.holdUntil?.toISOString() ?? null,
    createdAt: booking.createdAt.toISOString(),
  };
}

export const adminBookingDetailInclude = {
  court: true,
  customer: { include: { _count: { select: { bookings: true } } } },
  payments: { orderBy: { attempt: "asc" } },
  refunds: { orderBy: { createdAt: "desc" } },
  notifications: { orderBy: { createdAt: "desc" }, take: 30 },
  rescheduleRequests: { orderBy: { createdAt: "desc" } },
} satisfies Prisma.BookingInclude;

export type AdminBookingDetailPayload = Prisma.BookingGetPayload<{
  include: typeof adminBookingDetailInclude;
}>;

export function serializeAdminNotification(
  job: AdminBookingDetailPayload["notifications"][number],
  bookingCode = "",
  customerName = "",
): AdminNotification {
  return {
    id: job.id,
    bookingId: job.bookingId,
    bookingCode,
    customerName,
    template: job.template as never,
    toPhone: job.toPhone,
    status: job.status as never,
    attempts: job.attempts,
    nextAttemptAt: job.nextAttemptAt?.toISOString() ?? null,
    lastError: job.lastError,
    sentAt: job.sentAt?.toISOString() ?? null,
    createdAt: job.createdAt.toISOString(),
  };
}

export function serializeAdminBookingDetail(
  booking: AdminBookingDetailPayload,
  options: { revealPhone?: boolean } = {},
): AdminBookingDetail {
  return {
    ...serializeAdminBookingSummary(booking, options),
    customerName: booking.customer.name,
    customerPhone: options.revealPhone ? booking.customer.phone : maskPhone(booking.customer.phone),
    customer: {
      id: booking.customer.id,
      name: booking.customer.name,
      phone: options.revealPhone ? booking.customer.phone : maskPhone(booking.customer.phone),
      email: booking.customer.email,
      waConsentAt: booking.customer.waConsentAt?.toISOString() ?? null,
      waOptOutAt: booking.customer.waOptOutAt?.toISOString() ?? null,
      notes: booking.customer.notes,
      bookingCount: booking.customer._count.bookings,
    },
    depositAmount: booking.depositAmount,
    notes: booking.notes,
    cancelReason: booking.cancelReason,
    confirmedAt: booking.confirmedAt?.toISOString() ?? null,
    checkedInAt: booking.checkedInAt?.toISOString() ?? null,
    completedAt: booking.completedAt?.toISOString() ?? null,
    cancelledAt: booking.cancelledAt?.toISOString() ?? null,
    payments: booking.payments.map(serializePayment),
    refunds: booking.refunds.map(serializeRefund),
    notifications: booking.notifications.map((job) =>
      serializeAdminNotification(job, booking.code, booking.customer.name),
    ),
    rescheduleRequests: booking.rescheduleRequests.map((request) => ({
      id: request.id,
      status: request.status as never,
      requestedStartAt: request.requestedStartAt.toISOString(),
      requestedEndAt: request.requestedEndAt.toISOString(),
      requestedCourtId: request.requestedCourtId,
      reason: request.reason,
      createdAt: request.createdAt.toISOString(),
    })),
    audit: [],
  };
}
