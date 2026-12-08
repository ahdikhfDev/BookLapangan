import {
  maskPhone,
  renderTemplate,
  type NotificationTemplate,
  type WhatsAppTemplateData,
} from "@arenaku/shared";
import { prisma } from "../lib/db.js";
import { env } from "../env.js";
import { logger } from "../lib/logger.js";
import { newId } from "../lib/ids.js";

interface EnqueueInput {
  bookingId: string;
  template: NotificationTemplate;
  dedupeKey?: string;
  force?: boolean;
  refundEligible?: boolean;
}

export interface EnqueueResult {
  queued: boolean;
  reason?: string;
  jobId?: string;
}

/**
 * Creates a NotificationJob for a booking. Automatic sends respect consent and
 * opt-out silently; manual retries create a visible `skipped` job when blocked.
 */
export async function enqueueNotification(input: EnqueueInput): Promise<EnqueueResult> {
  const booking = await prisma.booking.findUnique({
    where: { id: input.bookingId },
    include: { customer: true, court: true, venue: true },
  });
  if (!booking) return { queued: false, reason: "booking_not_found" };

  const customer = booking.customer;
  const consented = Boolean(customer.waConsentAt) && !customer.waOptOutAt;
  const dedupeKey = input.dedupeKey ?? "auto";

  const existing = await prisma.notificationJob.findUnique({
    where: {
      bookingId_template_dedupeKey: {
        bookingId: booking.id,
        template: input.template,
        dedupeKey,
      },
    },
  });
  if (existing) return { queued: false, reason: "duplicate" };

  if (!consented) {
    if (input.force) {
      const job = await prisma.notificationJob
        .create({
          data: {
            id: newId(),
            bookingId: booking.id,
            template: input.template,
            toPhone: maskPhone(customer.phone),
            payloadJson: "{}",
            status: "skipped",
            dedupeKey,
            lastError: customer.waOptOutAt ? "opt_out" : "no_consent",
            nextAttemptAt: null,
          },
        })
        .catch(() => null);
      return { queued: false, reason: customer.waOptOutAt ? "opt_out" : "no_consent", jobId: job?.id };
    }
    return { queued: false, reason: "no_consent" };
  }

  const data: WhatsAppTemplateData & { holdUntil?: Date } = {
    venueName: booking.venue.name,
    customerName: customer.name,
    bookingCode: booking.code,
    courtName: booking.court.name,
    startAt: booking.startAt,
    endAt: booking.endAt,
    totalPrice: booking.totalPrice,
    depositAmount: booking.depositAmount,
    paidAmount: booking.paidAmount,
    remainingAmount: Math.max(0, booking.totalPrice - booking.paidAmount),
    statusUrl: `${env.APP_BASE_URL.replace(/\/$/, "")}/booking/${booking.code}`,
    // The cancellation template needs to know this decision.
    refundEligible: input.refundEligible ?? true,
    timezone: booking.venue.timezone,
    holdUntil: booking.holdUntil ?? undefined,
  };

  let text: string;
  try {
    text = renderTemplate(input.template, data);
  } catch (error) {
    logger.error({ err: error, template: input.template }, "failed to render WA template");
    return { queued: false, reason: "template_error" };
  }

  try {
    const job = await prisma.notificationJob.create({
      data: {
        id: newId(),
        bookingId: booking.id,
        template: input.template,
        toPhone: maskPhone(customer.phone),
        payloadJson: JSON.stringify({
          text,
          data: {
            ...data,
            startAt: data.startAt.toISOString(),
            endAt: data.endAt.toISOString(),
            holdUntil: data.holdUntil?.toISOString(),
          },
        }),
        status: "queued",
        dedupeKey,
        nextAttemptAt: new Date(),
      },
    });
    return { queued: true, jobId: job.id };
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      return { queued: false, reason: "duplicate" };
    }
    throw error;
  }
}

export async function markQueuedJobsSkipped(customerId: string, reason: string): Promise<void> {
  await prisma.notificationJob.updateMany({
    where: {
      status: { in: ["queued", "sending"] },
      booking: { customerId },
    },
    data: { status: "skipped", lastError: reason, nextAttemptAt: null },
  });
}

export function notificationTemplateLabel(template: string): string {
  return template;
}
