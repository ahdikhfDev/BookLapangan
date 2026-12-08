import {
  AppError,
  addDaysISO,
  computeDeposit,
  dayTypeForDate,
  formatInTimeZone,
  isValidDateISO,
  normalizePhone,
  timeToMinutes,
  timeRangesOverlap,
  venueDateISO,
  venueDateTime,
  venueDateStart,
  type BookingStatus,
  type CreateBookingInput,
  type ManualBookingInput,
} from "@arenaku/shared";
import { randomUUID } from "node:crypto";
import type { Court, Venue } from "@prisma/client";
import { prisma, withTransaction, type Tx } from "../lib/db.js";
import { generateBookingCode, newId } from "../lib/ids.js";
import { logger } from "../lib/logger.js";
import { audit } from "./audit.js";
import { getVenue } from "./venue.js";
import { pickPrice, type PriceRuleLike } from "./pricing.js";
import { enqueueNotification } from "./notifications.js";
import {
  createCancellationRefunds,
  createSnapForPayment,
  orderIdFor,
  refundEligibility,
} from "./payments.js";
import {
  publicBookingInclude,
  type PublicBookingPayload,
} from "./serializers.js";

const BOOKING_WINDOW_DAYS = 14;
const HOLD_MINUTES = 15;

interface ResolvedSlot {
  court: Court;
  dateISO: string;
  startTime: string;
  endTime: string;
  startAt: Date;
  endAt: Date;
  totalPrice: number;
  priceRuleId: string | null;
  deposit: number;
  dayType: ReturnType<typeof dayTypeForDate>;
}

/**
 * Validates a requested slot against venue hours, booking window, closures and
 * price rules. Re-run inside the write transaction to close race windows.
 */
async function resolveSlot(
  tx: Tx,
  input: { courtId: string; startAt: Date; venue: Venue; now?: Date; window?: boolean },
): Promise<ResolvedSlot> {
  const now = input.now ?? new Date();
  const venue = input.venue;
  const tz = venue.timezone || "Asia/Jakarta";

  const court = await tx.court.findUnique({ where: { id: input.courtId } });
  if (!court || court.venueId !== venue.id) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Lapangan tidak ditemukan.",
      details: [{ field: "courtId", message: "Lapangan tidak ditemukan" }],
    });
  }
  if (!court.isActive) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Lapangan sedang tidak aktif.",
      details: [{ field: "courtId", message: "Lapangan tidak aktif" }],
    });
  }

  if (Number.isNaN(input.startAt.getTime())) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Waktu mulai tidak valid.",
      details: [{ field: "startAt", message: "Format waktu tidak valid" }],
    });
  }

  const dateISO = venueDateISO(input.startAt, tz);
  if (!isValidDateISO(dateISO)) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Tanggal tidak valid.",
      details: [{ field: "startAt", message: "Tanggal tidak valid" }],
    });
  }

  const localTime = formatInTimeZone(input.startAt, tz, "HH:mm");
  const exact = venueDateTime(dateISO, localTime, tz);
  if (exact.getTime() !== input.startAt.getTime()) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Waktu mulai harus tepat pada awal slot.",
      details: [{ field: "startAt", message: "Bukan batas slot" }],
    });
  }

  if (input.window !== false) {
    const today = venueDateISO(now, tz);
    if (dateISO < today || dateISO > addDaysISO(today, BOOKING_WINDOW_DAYS - 1)) {
      throw new AppError("VALIDATION_ERROR", {
        message: "Tanggal di luar jendela pemesanan.",
        details: [{ field: "startAt", message: "Pilih tanggal dalam 14 hari ke depan" }],
      });
    }
  }

  const startMinutes = timeToMinutes(localTime);
  const openMinutes = timeToMinutes(venue.openTime);
  const closeMinutes = timeToMinutes(venue.closeTime);
  const endMinutes = startMinutes + venue.slotMinutes;
  if (startMinutes < openMinutes || endMinutes > closeMinutes) {
    throw new AppError("VALIDATION_ERROR", {
      message: `Slot harus berada di jam operasional ${venue.openTime}–${venue.closeTime}.`,
      details: [{ field: "startAt", message: "Di luar jam operasional" }],
    });
  }
  if ((startMinutes - openMinutes) % venue.slotMinutes !== 0) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Waktu mulai bukan kelipatan slot.",
      details: [{ field: "startAt", message: "Bukan kelipatan slot" }],
    });
  }

  const startAt = exact;
  if (startAt.getTime() <= now.getTime() + 15 * 60 * 1000) {
    throw new AppError("SLOT_UNAVAILABLE", {
      message: "Slot ini sudah lewat atau terlalu dekat dengan waktu sekarang.",
    });
  }

  const endTime = minutesToTimeLocal(startMinutes + venue.slotMinutes);
  const closures = await tx.closure.findMany({
    where: {
      date: new Date(`${dateISO}T00:00:00.000Z`),
      OR: [{ courtId: court.id }, { courtId: null }],
    },
  });
  const closure = closures.find((item) =>
    timeRangesOverlap(item.startTime, item.endTime, localTime, endTime),
  );
  if (closure) {
    throw new AppError("SLOT_UNAVAILABLE", {
      message: "Slot ini sedang diblokir oleh pengelola.",
    });
  }

  const booked = await tx.bookingSlot.findUnique({
    where: { courtId_startAt: { courtId: court.id, startAt } },
  });
  if (booked) {
    throw new AppError("SLOT_UNAVAILABLE");
  }

  const holiday = await tx.holiday.findUnique({
    where: { date: new Date(`${dateISO}T00:00:00.000Z`) },
  });
  const dayType = dayTypeForDate(dateISO, new Set(holiday ? [dateISO] : []));
  const rules = (await tx.priceRule.findMany({ where: { deletedAt: null } })) as PriceRuleLike[];
  const price = pickPrice(rules, court.id, dayType, localTime, court.basePricePerHour);
  const deposit = computeDeposit(price.price, venue.depositPercent);

  return {
    court,
    dateISO,
    startTime: localTime,
    endTime,
    startAt,
    endAt: new Date(startAt.getTime() + venue.slotMinutes * 60 * 1000),
    totalPrice: price.price,
    priceRuleId: price.ruleId,
    deposit: deposit.deposit,
    dayType,
  };
}

function minutesToTimeLocal(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

async function uniqueBookingCode(tx: Tx): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = generateBookingCode();
    const existing = await tx.booking.findUnique({ where: { code }, select: { id: true } });
    if (!existing) return code;
  }
  throw new AppError("INTERNAL_ERROR", { message: "Gagal membuat kode booking." });
}

async function upsertCustomer(
  tx: Tx,
  input: { name: string; phone: string; email?: string | null; waConsent: boolean },
) {
  const phone = normalizePhone(input.phone);
  if (!phone) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Nomor HP tidak valid.",
      details: [{ field: "customer.phone", message: "Nomor HP tidak valid" }],
    });
  }
  const existing = await tx.customer.findUnique({ where: { phone } });
  const now = new Date();

  if (!existing) {
    return tx.customer.create({
      data: {
        id: newId(),
        name: input.name,
        phone,
        email: input.email?.toLowerCase() ?? null,
        waConsentAt: input.waConsent ? now : null,
      },
    });
  }

  const shouldGrantConsent = input.waConsent && !existing.waOptOutAt && !existing.waConsentAt;
  return tx.customer.update({
    where: { id: existing.id },
    data: {
      name: input.name,
      ...(input.email ? { email: input.email.toLowerCase() } : {}),
      ...(shouldGrantConsent ? { waConsentAt: now } : {}),
    },
  });
}

async function checkHoldLimits(
  tx: Tx,
  customerId: string,
  venue: Venue,
  now: Date,
): Promise<void> {
  const activeHolds = await tx.booking.count({
    where: {
      customerId,
      status: "pending_payment",
      holdUntil: { gt: now },
    },
  });
  if (activeHolds >= 2) {
    throw new AppError("HOLD_LIMIT_REACHED", {
      message: "Kamu masih punya 2 booking yang menunggu pembayaran. Selesaikan dulu.",
    });
  }
  const today = venueDateISO(now, venue.timezone);
  const todayStart = venueDateStart(today, venue.timezone);
  const holdsToday = await tx.booking.count({
    where: {
      customerId,
      createdAt: { gte: todayStart },
      status: { in: ["pending_payment", "confirmed", "completed"] },
    },
  });
  if (holdsToday >= 3) {
    throw new AppError("HOLD_LIMIT_REACHED", {
      message: "Batas 3 booking per nomor HP per hari sudah tercapai.",
    });
  }
}

export interface CreateBookingResult {
  booking: PublicBookingPayload;
  replayed: boolean;
  providerUnavailable: boolean;
}

export async function createPublicBooking(
  input: CreateBookingInput,
  idempotencyKey: string,
  context: { ip?: string | null; userAgent?: string | null } = {},
): Promise<{ bookingId: string; code: string; replayed: boolean; providerUnavailable: boolean }> {
  if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 100) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Idempotency-Key wajib diisi.",
      details: [{ field: "Idempotency-Key", message: "Wajib diisi" }],
    });
  }

  const existing = await prisma.booking.findUnique({
    where: { idempotencyKey },
    select: { id: true, code: true },
  });
  if (existing) {
    return {
      bookingId: existing.id,
      code: existing.code,
      replayed: true,
      providerUnavailable: false,
    };
  }

  const venue = await getVenue();
  const now = new Date();
  const startAt = new Date(input.startAt);

  let created: { bookingId: string; code: string; paymentId: string | null; requiresPayment: boolean };

  try {
    created = await withTransaction(async (tx) => {
      const slot = await resolveSlot(tx, {
        courtId: input.courtId,
        startAt,
        venue,
        now,
      });
      const customer = await upsertCustomer(tx, {
        ...input.customer,
        waConsent: input.waConsent,
      });
      await checkHoldLimits(tx, customer.id, venue, now);
      const code = await uniqueBookingCode(tx);
      const requiresPayment = slot.deposit > 0;
      const holdUntil = requiresPayment
        ? new Date(now.getTime() + HOLD_MINUTES * 60 * 1000)
        : null;

      const booking = await tx.booking.create({
        data: {
          id: newId(),
          code,
          venueId: venue.id,
          courtId: slot.court.id,
          customerId: customer.id,
          startAt: slot.startAt,
          endAt: slot.endAt,
          status: requiresPayment ? "pending_payment" : "confirmed",
          source: "online",
          totalPrice: slot.totalPrice,
          depositAmount: slot.deposit,
          paidAmount: 0,
          priceRuleId: slot.priceRuleId,
          holdUntil,
          confirmedAt: requiresPayment ? null : now,
          idempotencyKey,
          slots: {
            create: {
              id: newId(),
              courtId: slot.court.id,
              startAt: slot.startAt,
            },
          },
        },
      });

      let paymentId: string | null = null;
      if (requiresPayment) {
        const payment = await tx.payment.create({
          data: {
            id: newId(),
            bookingId: booking.id,
            provider: "midtrans",
            providerOrderId: orderIdFor(code, 1),
            attempt: 1,
            amount: slot.deposit,
            status: "pending",
            expiresAt: holdUntil,
          },
        });
        paymentId = payment.id;
      }

      await audit(
        {
          action: "booking.create",
          entityType: "booking",
          entityId: booking.id,
          after: {
            code,
            courtId: slot.court.id,
            startAt: slot.startAt.toISOString(),
            totalPrice: slot.totalPrice,
            deposit: slot.deposit,
          },
          ip: context.ip,
          userAgent: context.userAgent,
        },
        tx,
      );

      return { bookingId: booking.id, code, paymentId, requiresPayment };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (
      error instanceof Error &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      const replayed = await prisma.booking.findUnique({
        where: { idempotencyKey },
        select: { id: true, code: true },
      });
      if (replayed) {
        return {
          bookingId: replayed.id,
          code: replayed.code,
          replayed: true,
          providerUnavailable: false,
        };
      }
      throw new AppError("SLOT_UNAVAILABLE");
    }
    throw error;
  }

  let providerUnavailable = false;
  if (created.paymentId) {
    try {
      await createSnapForPayment(created.paymentId);
    } catch (error) {
      providerUnavailable = true;
      logger.warn(
        { err: error, bookingId: created.bookingId },
        "booking created but snap transaction failed",
      );
    }
  } else if (!created.requiresPayment) {
    await enqueueNotification({
      bookingId: created.bookingId,
      template: "booking_confirmed",
    }).catch(() => undefined);
  }

  return { ...created, replayed: false, providerUnavailable };
}

export async function findPublicBooking(code: string) {
  return prisma.booking.findUnique({
    where: { code },
    include: publicBookingInclude,
  });
}

export async function lookupBooking(code: string, phoneLast4: string) {
  const booking = await prisma.booking.findUnique({
    where: { code },
    include: publicBookingInclude,
  });
  if (!booking) return null;
  const phone = normalizePhone(booking.customer.phone);
  if (!phone || !phone.endsWith(phoneLast4)) return null;
  return booking;
}

export async function cancelBookingAsCustomer(input: {
  code: string;
  reason: string;
  ip?: string | null;
  userAgent?: string | null;
}) {
  const venue = await getVenue();
  const now = new Date();
  const existing = await prisma.booking.findUnique({
    where: { code: input.code },
    include: { payments: true },
  });
  if (!existing) throw new AppError("BOOKING_NOT_FOUND");
  if (!["pending_payment", "confirmed"].includes(existing.status)) {
    throw new AppError("BOOKING_NOT_CANCELLABLE");
  }
  if (existing.startAt.getTime() <= now.getTime()) {
    throw new AppError("BOOKING_NOT_CANCELLABLE", {
      message: "Jadwal sudah lewat, booking tidak bisa dibatalkan.",
    });
  }

  const eligibility = refundEligibility(existing.startAt, venue.cancelCutoffHours, now);

  await withTransaction(async (tx) => {
    const current = await tx.booking.findUnique({
      where: { code: input.code },
      include: { payments: true },
    });
    if (!current || !["pending_payment", "confirmed"].includes(current.status)) {
      throw new AppError("BOOKING_NOT_CANCELLABLE");
    }

    await tx.booking.update({
      where: { id: current.id },
      data: {
        status: "cancelled",
        cancelledAt: now,
        cancelReason: input.reason,
        holdUntil: null,
      },
    });
    await tx.bookingSlot.deleteMany({ where: { bookingId: current.id } });
    await tx.payment.updateMany({
      where: { bookingId: current.id, status: "pending" },
      data: { status: "expired" },
    });
    await tx.rescheduleRequest.updateMany({
      where: { bookingId: current.id, status: "requested" },
      data: { status: "rejected", decidedAt: now, reason: "Booking dibatalkan" },
    });

    if (eligibility.eligible && current.paidAmount > 0) {
      await createCancellationRefunds(tx, current.id, `Pembatalan pelanggan: ${input.reason}`, "customer");
    }

    await audit(
      {
        action: "booking.cancel",
        entityType: "booking",
        entityId: current.id,
        before: { status: current.status, paidAmount: current.paidAmount },
        after: {
          status: "cancelled",
          reason: input.reason,
          by: "customer",
          refundEligible: eligibility.eligible,
        },
        ip: input.ip,
        userAgent: input.userAgent,
      },
      tx,
    );
  });

  await enqueueNotification({
    bookingId: existing.id,
    template: "booking_cancelled",
    refundEligible: eligibility.eligible,
    dedupeKey: `auto`,
  }).catch((error) => logger.warn({ err: error }, "failed to enqueue cancellation notification"));

  return { eligibility };
}

export interface RescheduleRequestInput {
  code: string;
  requestedCourtId: string;
  requestedStartAt: string;
  reason?: string;
  ip?: string | null;
  userAgent?: string | null;
}

export async function requestReschedule(input: RescheduleRequestInput) {
  const venue = await getVenue();
  const now = new Date();
  const booking = await prisma.booking.findUnique({
    where: { code: input.code },
    include: { rescheduleRequests: true },
  });
  if (!booking) throw new AppError("BOOKING_NOT_FOUND");
  if (booking.status !== "confirmed") {
    throw new AppError("RESCHEDULE_NOT_ALLOWED", {
      message: "Reschedule hanya untuk booking yang sudah dikonfirmasi.",
    });
  }
  const hours = (booking.startAt.getTime() - now.getTime()) / 3_600_000;
  if (hours < venue.cancelCutoffHours) {
    throw new AppError("RESCHEDULE_NOT_ALLOWED", {
      message: `Reschedule maksimal ${venue.cancelCutoffHours} jam sebelum jadwal.`,
    });
  }
  if (
    booking.rescheduleRequests.some((request) =>
      ["requested", "approved"].includes(request.status),
    )
  ) {
    throw new AppError("RESCHEDULE_NOT_ALLOWED", {
      message: "Booking ini sudah punya permintaan reschedule.",
    });
  }

  const startAt = new Date(input.requestedStartAt);
  const request = await withTransaction(async (tx) => {
    const slot = await resolveSlot(tx, {
      courtId: input.requestedCourtId,
      startAt,
      venue,
      now,
    });
    if (
      slot.court.id === booking.courtId &&
      slot.startAt.getTime() === booking.startAt.getTime()
    ) {
      throw new AppError("VALIDATION_ERROR", { message: "Pilih jadwal yang berbeda." });
    }
    const created = await tx.rescheduleRequest.create({
      data: {
        id: newId(),
        bookingId: booking.id,
        requestedCourtId: slot.court.id,
        requestedStartAt: slot.startAt,
        requestedEndAt: slot.endAt,
        reason: input.reason ?? null,
        status: "requested",
        requestedBy: "customer",
      },
      include: { requestedCourt: true },
    });
    await audit(
      {
        action: "reschedule.request",
        entityType: "reschedule",
        entityId: created.id,
        after: {
          bookingId: booking.id,
          courtId: slot.court.id,
          startAt: slot.startAt.toISOString(),
          by: "customer",
        },
        ip: input.ip,
        userAgent: input.userAgent,
      },
      tx,
    );
    return created;
  });

  return request;
}

export async function approveReschedule(
  requestId: string,
  actor: { id: string; name: string; ip?: string | null; userAgent?: string | null },
) {
  const venue = await getVenue();
  const now = new Date();
  let newBookingId = "";

  await withTransaction(async (tx) => {
    const request = await tx.rescheduleRequest.findUnique({
      where: { id: requestId },
      include: { booking: true },
    });
    if (!request) throw new AppError("PAYMENT_NOT_FOUND", { message: "Permintaan tidak ditemukan." });
    if (request.status !== "requested") {
      throw new AppError("VALIDATION_ERROR", { message: "Permintaan sudah diputuskan." });
    }
    if (request.booking.status !== "confirmed") {
      throw new AppError("RESCHEDULE_NOT_ALLOWED", {
        message: "Booking tidak lagi dalam status terkonfirmasi.",
      });
    }

    const slot = await resolveSlot(tx, {
      courtId: request.requestedCourtId,
      startAt: request.requestedStartAt,
      venue,
      now,
    });

    await tx.bookingSlot.deleteMany({ where: { bookingId: request.bookingId } });
    await tx.bookingSlot.create({
      data: {
        id: newId(),
        bookingId: request.bookingId,
        courtId: slot.court.id,
        startAt: slot.startAt,
      },
    });

    await tx.booking.update({
      where: { id: request.bookingId },
      data: {
        courtId: slot.court.id,
        startAt: slot.startAt,
        endAt: slot.endAt,
        totalPrice: slot.totalPrice,
        depositAmount: slot.deposit,
        priceRuleId: slot.priceRuleId,
      },
    });
    await tx.rescheduleRequest.update({
      where: { id: request.id },
      data: { status: "approved", decidedByUserId: actor.id, decidedAt: now },
    });
    await tx.rescheduleRequest.updateMany({
      where: { bookingId: request.bookingId, status: "requested", id: { not: request.id } },
      data: { status: "rejected", decidedByUserId: actor.id, decidedAt: now },
    });
    await audit(
      {
        actorUserId: actor.id,
        action: "reschedule.approve",
        entityType: "booking",
        entityId: request.bookingId,
        before: {
          courtId: request.booking.courtId,
          startAt: request.booking.startAt.toISOString(),
          totalPrice: request.booking.totalPrice,
        },
        after: {
          courtId: slot.court.id,
          startAt: slot.startAt.toISOString(),
          totalPrice: slot.totalPrice,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
      tx,
    );
    newBookingId = request.bookingId;
  });

  await enqueueNotification({
    bookingId: newBookingId,
    template: "booking_rescheduled",
    dedupeKey: `reschedule:${requestId}`,
  }).catch((error) => logger.warn({ err: error }, "failed to enqueue reschedule notification"));

  return prisma.booking.findUnique({ where: { id: newBookingId } });
}

export async function rejectReschedule(
  requestId: string,
  reason: string,
  actor: { id: string; ip?: string | null; userAgent?: string | null },
) {
  return withTransaction(async (tx) => {
    const request = await tx.rescheduleRequest.findUnique({ where: { id: requestId } });
    if (!request) throw new AppError("PAYMENT_NOT_FOUND", { message: "Permintaan tidak ditemukan." });
    if (request.status !== "requested") {
      throw new AppError("VALIDATION_ERROR", { message: "Permintaan sudah diputuskan." });
    }
    const updated = await tx.rescheduleRequest.update({
      where: { id: requestId },
      data: {
        status: "rejected",
        decidedByUserId: actor.id,
        decidedAt: new Date(),
        reason,
      },
    });
    await audit(
      {
        actorUserId: actor.id,
        action: "reschedule.reject",
        entityType: "reschedule",
        entityId: requestId,
        after: { reason },
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
      tx,
    );
    return updated;
  });
}

export async function changeBookingStatus(input: {
  bookingId: string;
  action: "confirm" | "complete" | "no_show" | "cancel";
  reason?: string;
  refund?: boolean;
  overrideReason?: string;
  actor: { id: string; name: string; ip?: string | null; userAgent?: string | null };
  now?: Date;
}) {
  const now = input.now ?? new Date();
  let bookingId = "";
  let enqueueConfirm = false;
  let enqueueCancel = false;
  let refundEligible = false;

  await withTransaction(async (tx) => {
    const booking = await tx.booking.findUnique({
      where: { id: input.bookingId },
      include: { payments: true },
    });
    if (!booking) throw new AppError("BOOKING_NOT_FOUND");
    const before = { status: booking.status };

    if (input.action === "confirm") {
      if (booking.status === "confirmed") return;
      if (booking.status !== "pending_payment") {
        throw new AppError("VALIDATION_ERROR", {
          message: "Hanya booking yang menunggu pembayaran bisa dikonfirmasi.",
        });
      }
      if (
        booking.depositAmount > 0 &&
        booking.paidAmount < booking.depositAmount &&
        !input.overrideReason
      ) {
        throw new AppError("VALIDATION_ERROR", {
          message: "DP belum diterima. Catat pembayaran dulu atau isi alasan override.",
          details: [{ field: "overrideReason", message: "Wajib untuk konfirmasi tanpa DP" }],
        });
      }
      await tx.booking.update({
        where: { id: booking.id },
        data: { status: "confirmed", confirmedAt: now, holdUntil: null },
      });
      enqueueConfirm = true;
      bookingId = booking.id;
    } else if (input.action === "complete") {
      if (booking.status !== "confirmed") {
        throw new AppError("VALIDATION_ERROR", {
          message: "Hanya booking terkonfirmasi yang bisa ditandai selesai.",
        });
      }
      await tx.booking.update({
        where: { id: booking.id },
        data: { status: "completed", completedAt: now },
      });
      bookingId = booking.id;
    } else if (input.action === "no_show") {
      if (booking.status !== "confirmed") {
        throw new AppError("VALIDATION_ERROR", {
          message: "Hanya booking terkonfirmasi yang bisa ditandai no-show.",
        });
      }
      if (now.getTime() < booking.startAt.getTime() + 15 * 60 * 1000) {
        throw new AppError("VALIDATION_ERROR", {
          message: "No-show baru bisa ditandai 15 menit setelah jam mulai.",
        });
      }
      await tx.booking.update({
        where: { id: booking.id },
        data: { status: "no_show" },
      });
      bookingId = booking.id;
    } else {
      if (!["pending_payment", "confirmed"].includes(booking.status)) {
        throw new AppError("BOOKING_NOT_CANCELLABLE");
      }
      refundEligible = refundEligibility(
        booking.startAt,
        (await tx.venue.findFirst())?.cancelCutoffHours ?? 18,
        now,
      ).eligible;
      await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: "cancelled",
          cancelledAt: now,
          cancelReason: input.reason ?? "Dibatalkan oleh admin",
          holdUntil: null,
        },
      });
      await tx.bookingSlot.deleteMany({ where: { bookingId: booking.id } });
      await tx.payment.updateMany({
        where: { bookingId: booking.id, status: "pending" },
        data: { status: "expired" },
      });
      await tx.rescheduleRequest.updateMany({
        where: { bookingId: booking.id, status: "requested" },
        data: { status: "rejected", decidedAt: now, reason: "Booking dibatalkan" },
      });
      if (input.refund && booking.paidAmount > 0) {
        await createCancellationRefunds(
          tx,
          booking.id,
          input.reason ?? "Pembatalan oleh admin",
          "admin",
        );
      }
      enqueueCancel = true;
      bookingId = booking.id;
    }

    await audit(
      {
        actorUserId: input.actor.id,
        action: `booking.${input.action}`,
        entityType: "booking",
        entityId: booking.id,
        before,
        after: {
          status:
            input.action === "confirm"
              ? "confirmed"
              : input.action === "complete"
                ? "completed"
                : input.action === "no_show"
                  ? "no_show"
                  : "cancelled",
          reason: input.reason,
          refund: Boolean(input.refund),
          overrideReason: input.overrideReason,
        },
        ip: input.actor.ip,
        userAgent: input.actor.userAgent,
      },
      tx,
    );
  });

  if (enqueueConfirm && bookingId) {
    await enqueueNotification({ bookingId, template: "booking_confirmed" });
  }
  if (enqueueCancel && bookingId) {
    await enqueueNotification({
      bookingId,
      template: "booking_cancelled",
      refundEligible,
    });
  }
}

export async function createManualBooking(
  input: ManualBookingInput,
  actor: { id: string; name: string; ip?: string | null; userAgent?: string | null },
) {
  const venue = await getVenue();
  const now = new Date();
  const startAt = new Date(input.startAt);

  const result = await withTransaction(async (tx) => {
    const slot = await resolveSlot(tx, {
      courtId: input.courtId,
      startAt,
      venue,
      now,
    });
    const total = input.overridePrice ?? slot.totalPrice;
    if (input.overridePrice && !input.overrideReason) {
      throw new AppError("VALIDATION_ERROR", {
        message: "Alasan override harga wajib diisi.",
        details: [{ field: "overrideReason", message: "Wajib diisi" }],
      });
    }
    const deposit = computeDeposit(total, venue.depositPercent);
    const customer = await upsertCustomer(tx, {
      name: input.customer.name,
      phone: input.customer.phone,
      email: input.customer.email,
      waConsent: input.waConsent,
    });
    const code = await uniqueBookingCode(tx);

    let paidAmount = 0;
    let paymentAmount = 0;
    if (input.payment.mode === "deposit_paid") {
      paymentAmount = input.payment.amount ?? deposit.deposit;
      if (paymentAmount <= 0 || paymentAmount > total) {
        throw new AppError("VALIDATION_ERROR", {
          message: "Nominal DP tidak valid.",
          details: [{ field: "payment.amount", message: "Nominal tidak valid" }],
        });
      }
      paidAmount = paymentAmount;
    } else if (input.payment.mode === "paid_full") {
      paymentAmount = total;
      paidAmount = total;
    }

    const booking = await tx.booking.create({
      data: {
        id: newId(),
        code,
        venueId: venue.id,
        courtId: slot.court.id,
        customerId: customer.id,
        startAt: slot.startAt,
        endAt: slot.endAt,
        status: "confirmed",
        source: input.source,
        totalPrice: total,
        depositAmount: deposit.deposit,
        paidAmount,
        priceRuleId: slot.priceRuleId,
        holdUntil: null,
        confirmedAt: now,
        notes: input.overrideReason ? `Override harga: ${input.overrideReason}` : null,
        createdByUserId: actor.id,
        idempotencyKey: randomUUID(),
        slots: {
          create: {
            id: newId(),
            courtId: slot.court.id,
            startAt: slot.startAt,
          },
        },
        payments:
          paymentAmount > 0
            ? {
                create: {
                  id: newId(),
                  provider: "manual",
                  amount: paymentAmount,
                  status: "paid",
                  method: input.payment.method,
                  providerTransactionId: input.payment.reference ?? null,
                  paidAt: now,
                  notes: input.payment.note,
                },
              }
            : undefined,
      },
    });

    await audit(
      {
        actorUserId: actor.id,
        action: "booking.manual_create",
        entityType: "booking",
        entityId: booking.id,
        after: {
          code,
          courtId: slot.court.id,
          startAt: slot.startAt.toISOString(),
          total,
          paidAmount,
          source: input.source,
          overridePrice: input.overridePrice ?? null,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
      tx,
    );

    return { bookingId: booking.id, code, waAllowed: input.sendWa && input.waConsent };
  });

  if (result.waAllowed) {
    await enqueueNotification({
      bookingId: result.bookingId,
      template: "booking_confirmed",
      dedupeKey: "auto",
    });
  }

  return result;
}

export async function getBookingAdminDetail(
  bookingId: string,
  options: { revealPhone?: boolean } = {},
) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      court: true,
      customer: { include: { _count: { select: { bookings: true } } } },
      payments: { orderBy: { attempt: "asc" } },
      refunds: { orderBy: { createdAt: "desc" } },
      notifications: { orderBy: { createdAt: "desc" }, take: 30 },
      rescheduleRequests: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!booking) throw new AppError("BOOKING_NOT_FOUND");
  return { booking, options };
}

export async function expireBookingNow(bookingId: string) {
  const now = new Date();
  await withTransaction(async (tx) => {
    const result = await tx.booking.updateMany({
      where: { id: bookingId, status: "pending_payment" },
      data: { status: "expired", holdUntil: null },
    });
    if (result.count === 0) return;
    await tx.bookingSlot.deleteMany({ where: { bookingId } });
    await tx.payment.updateMany({
      where: { bookingId, status: "pending" },
      data: { status: "expired" },
    });
  });
  return now;
}

export type { BookingStatus };
export type BookingWithRelations = PublicBookingPayload;
