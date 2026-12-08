import cron, { type ScheduledTask } from "node-cron";
import { addDaysISO, formatInTimeZone, venueDateISO, venueDateStart, venueDateEnd } from "@arenaku/shared";
import { prisma, withTransaction } from "../lib/db.js";
import { env } from "../env.js";
import { logger } from "../lib/logger.js";
import { getSessionStatus, sendText } from "../integrations/waha.js";
import { enqueueNotification } from "../services/notifications.js";
import { reconcilePendingPayments } from "../services/payments.js";
import { getVenue } from "../services/venue.js";
import { audit } from "../services/audit.js";

let running = false;
let task: ScheduledTask | null = null;
let lastReconcileAt = 0;
let lastCleanupDate = "";

export async function expireHolds(now = new Date()): Promise<number> {
  const bookings = await prisma.booking.findMany({
    where: { status: "pending_payment", holdUntil: { lte: now } },
    take: 100,
    select: { id: true },
  });

  let expired = 0;
  for (const item of bookings) {
    const changed = await withTransaction(async (tx) => {
      const result = await tx.booking.updateMany({
        where: { id: item.id, status: "pending_payment", holdUntil: { lte: now } },
        data: { status: "expired", holdUntil: null },
      });
      if (result.count === 0) return false;
      await tx.bookingSlot.deleteMany({ where: { bookingId: item.id } });
      await tx.payment.updateMany({
        where: { bookingId: item.id, status: "pending" },
        data: { status: "expired" },
      });
      await audit(
        {
          action: "booking.expire",
          entityType: "booking",
          entityId: item.id,
          after: { status: "expired", by: "worker" },
        },
        tx,
      );
      return true;
    });
    if (!changed) continue;
    expired += 1;

    const venue = await getVenue().catch(() => null);
    if (venue?.reminderExpiredEnabled) {
      await enqueueNotification({
        bookingId: item.id,
        template: "booking_expired",
      }).catch(() => undefined);
    }
  }

  if (expired > 0) logger.info({ expired }, "expired pending bookings");
  return expired;
}

export async function enqueueReminders(now = new Date()): Promise<number> {
  const venue = await getVenue();
  const tz = venue.timezone;
  const today = venueDateISO(now, tz);
  const localTime = formatInTimeZone(now, tz, "HH:mm");
  let queued = 0;

  if (localTime >= venue.reminderH1Time) {
    const tomorrow = addDaysISO(today, 1);
    const bookings = await prisma.booking.findMany({
      where: {
        status: "confirmed",
        startAt: { gte: venueDateStart(tomorrow, tz), lt: venueDateEnd(tomorrow, tz) },
        customer: {
          waConsentAt: { not: null },
          waOptOutAt: null,
        },
      },
      select: { id: true },
    });
    for (const booking of bookings) {
      const result = await enqueueNotification({
        bookingId: booking.id,
        template: "reminder_h1",
      });
      if (result.queued) queued += 1;
    }
  }

  if (venue.reminderH2Enabled) {
    const from = new Date(now.getTime() + 115 * 60 * 1000);
    const to = new Date(now.getTime() + 125 * 60 * 1000);
    const bookings = await prisma.booking.findMany({
      where: {
        status: "confirmed",
        startAt: { gte: from, lte: to },
        customer: { waConsentAt: { not: null }, waOptOutAt: null },
      },
      select: { id: true, startAt: true, createdAt: true },
    });
    for (const booking of bookings) {
      // A booking created less than two hours before play does not get an H-2 reminder.
      if (booking.createdAt.getTime() > booking.startAt.getTime() - 2 * 60 * 60 * 1000) {
        continue;
      }
      const result = await enqueueNotification({
        bookingId: booking.id,
        template: "reminder_h2",
      });
      if (result.queued) queued += 1;
    }
  }

  if (queued > 0) logger.info({ queued }, "queued whatsapp reminders");
  return queued;
}

function backoffMinutes(attempts: number): number {
  if (attempts <= 1) return 1;
  if (attempts === 2) return 5;
  return 15;
}

export async function sendQueuedNotifications(now = new Date()): Promise<number> {
  const sessionStatus = await getSessionStatus();
  if (sessionStatus !== "WORKING") {
    logger.warn({ sessionStatus }, "whatsapp session not ready; leaving jobs queued");
    return 0;
  }

  const jobs = await prisma.notificationJob.findMany({
    where: {
      status: "queued",
      OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
    },
    orderBy: { createdAt: "asc" },
    take: 20,
    include: { booking: { include: { customer: true } } },
  });

  let sent = 0;
  for (const job of jobs) {
    const claimed = await prisma.notificationJob.updateMany({
      where: { id: job.id, status: "queued" },
      data: { status: "sending" },
    });
    if (claimed.count === 0) continue;

    let text = "";
    try {
      const parsed = JSON.parse(job.payloadJson || "{}") as { text?: string };
      text = parsed.text ?? "";
    } catch {
      text = "";
    }
    if (!text) {
      await prisma.notificationJob.update({
        where: { id: job.id },
        data: {
          status: "skipped",
          lastError: "payload_missing",
          nextAttemptAt: null,
        },
      });
      continue;
    }

    if (job.booking.customer.waOptOutAt) {
      await prisma.notificationJob.update({
        where: { id: job.id },
        data: { status: "skipped", lastError: "opt_out", nextAttemptAt: null },
      });
      continue;
    }

    const phone = job.booking.customer.phone;
    try {
      const result = await sendText({ to: phone, text });
      await prisma.notificationJob.update({
        where: { id: job.id },
        data: {
          status: "sent",
          sentAt: new Date(),
          providerMessageId: result.providerMessageId,
          lastError: null,
        },
      });
      sent += 1;
    } catch (error) {
      const attempts = job.attempts + 1;
      const failed = attempts >= 3;
      await prisma.notificationJob.update({
        where: { id: job.id },
        data: {
          status: failed ? "failed" : "queued",
          attempts,
          nextAttemptAt: failed
            ? null
            : new Date(Date.now() + backoffMinutes(attempts) * 60 * 1000),
          lastError: error instanceof Error ? error.message.slice(0, 500) : "unknown_error",
        },
      });
      logger.warn({ err: error, jobId: job.id, attempts }, "whatsapp send failed");
    }

    if (env.SEND_DELAY_MS > 0) {
      await new Promise((resolve) => setTimeout(resolve, env.SEND_DELAY_MS));
    }
  }

  if (sent > 0) logger.info({ sent }, "whatsapp jobs sent");
  return sent;
}

export async function cleanup(now = new Date()): Promise<void> {
  const today = now.toISOString().slice(0, 10);
  if (lastCleanupDate === today) return;
  lastCleanupDate = today;

  const cutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  await prisma.notificationJob.updateMany({
    where: { createdAt: { lt: cutoff } },
    data: { payloadJson: "{}" },
  });
  await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } });
  await prisma.notificationJob.updateMany({
    where: {
      status: "sending",
      updatedAt: { lt: new Date(now.getTime() - 10 * 60 * 1000) },
    },
    data: { status: "queued", nextAttemptAt: now },
  });
}

export async function runWorkerOnce(now = new Date()): Promise<void> {
  if (running) return;
  running = true;
  try {
    await expireHolds(now);
    await enqueueReminders(now);
    await sendQueuedNotifications(now);
    if (now.getTime() - lastReconcileAt > 10 * 60 * 1000) {
      lastReconcileAt = now.getTime();
      await reconcilePendingPayments(now);
    }
    await cleanup(now);
  } catch (error) {
    logger.error({ err: error }, "worker run failed");
  } finally {
    running = false;
  }
}

export function startWorker(): void {
  if (!env.WORKER_ENABLED || env.NODE_ENV === "test") return;
  if (task) return;
  task = cron.schedule("* * * * *", () => {
    void runWorkerOnce();
  });
  void runWorkerOnce();
  logger.info("notification worker started (every minute)");
}

export function stopWorker(): void {
  task?.stop();
  task = null;
}
