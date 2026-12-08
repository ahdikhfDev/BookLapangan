import { Router } from "express";
import {
  AppError,
  closureInputSchema,
  courtInputSchema,
  formatInTimeZone,
  holidayInputSchema,
  priceRuleInputSchema,
  timeRangesOverlap,
  timeToMinutes,
  venueDateEnd,
  venueDateStart,
  venueUpdateSchema,
} from "@arenaku/shared";
import { prisma } from "../../lib/db.js";
import { newId } from "../../lib/ids.js";
import { requireRole } from "../../middleware/auth.js";
import { auditFromRequest } from "../../services/audit.js";
import { getVenue } from "../../services/venue.js";

export const courtsRouter = Router();

// ── Courts ─────────────────────────────────────────────────────────────────

courtsRouter.get("/courts", requireRole("admin"), async (_req, res) => {
  const courts = await prisma.court.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  res.json({ data: courts });
});

courtsRouter.post("/courts", requireRole("admin"), async (req, res) => {
  const body = courtInputSchema.parse(req.body);
  const venue = await getVenue();
  const court = await prisma.court.create({
    data: { id: newId(), venueId: venue.id, ...body },
  });
  await auditFromRequest(req, {
    action: "court.create",
    entityType: "court",
    entityId: court.id,
    after: court,
  });
  res.status(201).json({ data: court });
});

courtsRouter.patch("/courts/:id", requireRole("admin"), async (req, res) => {
  const body = courtInputSchema.partial().parse(req.body);
  const before = await prisma.court.findUnique({ where: { id: String(req.params.id) } });
  if (!before) throw new AppError("BOOKING_NOT_FOUND", { message: "Lapangan tidak ditemukan." });
  const court = await prisma.court.update({ where: { id: before.id }, data: body });
  await auditFromRequest(req, {
    action: "court.update",
    entityType: "court",
    entityId: court.id,
    before,
    after: court,
  });
  res.json({ data: court });
});

courtsRouter.delete("/courts/:id", requireRole("admin"), async (req, res) => {
  const court = await prisma.court.findUnique({ where: { id: String(req.params.id) } });
  if (!court) throw new AppError("BOOKING_NOT_FOUND", { message: "Lapangan tidak ditemukan." });
  const active = await prisma.booking.findMany({
    where: {
      courtId: court.id,
      status: { in: ["pending_payment", "confirmed"] },
      startAt: { gt: new Date() },
    },
    select: { code: true, startAt: true },
    take: 20,
  });
  if (active.length > 0) {
    throw new AppError("COURT_HAS_ACTIVE_BOOKINGS", {
      message: "Lapangan masih punya booking aktif di masa depan.",
      details: active.map((booking) => ({
        field: "booking",
        message: `${booking.code} · ${booking.startAt.toISOString()}`,
      })),
    });
  }
  const updated = await prisma.court.update({
    where: { id: court.id },
    data: { isActive: false },
  });
  await auditFromRequest(req, {
    action: "court.deactivate",
    entityType: "court",
    entityId: court.id,
    before: { isActive: true },
    after: { isActive: false },
  });
  res.json({ data: updated });
});

// ── Price rules ────────────────────────────────────────────────────────────

async function assertNoRuleOverlap(input: {
  courtId: string | null;
  dayType: string;
  startTime: string;
  endTime: string;
  excludeId?: string;
}) {
  if (timeToMinutes(input.startTime) >= timeToMinutes(input.endTime)) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Jam selesai harus setelah jam mulai.",
      details: [{ field: "endTime", message: "Harus setelah jam mulai" }],
    });
  }
  const rules = await prisma.priceRule.findMany({
    where: {
      courtId: input.courtId,
      dayType: input.dayType,
      deletedAt: null,
      ...(input.excludeId ? { id: { not: input.excludeId } } : {}),
    },
  });
  const overlap = rules.find((rule) =>
    timeRangesOverlap(input.startTime, input.endTime, rule.startTime, rule.endTime),
  );
  if (overlap) {
    throw new AppError("PRICE_RULE_OVERLAP", {
      message: `Rentang ${input.startTime}–${input.endTime} tumpang tindih dengan ${overlap.startTime}–${overlap.endTime}.`,
      details: [
        {
          field: "startTime",
          message: `Bentrok dengan aturan ${overlap.startTime}–${overlap.endTime}`,
        },
      ],
    });
  }
}

courtsRouter.get("/price-rules", requireRole("admin"), async (_req, res) => {
  const rules = await prisma.priceRule.findMany({
    where: { deletedAt: null },
    include: { court: { select: { id: true, name: true } } },
    orderBy: [{ dayType: "asc" }, { startTime: "asc" }],
  });
  res.json({ data: rules });
});

courtsRouter.post("/price-rules", requireRole("admin"), async (req, res) => {
  const body = priceRuleInputSchema.parse(req.body);
  const courtId = body.courtId ?? null;
  await assertNoRuleOverlap({ ...body, courtId });
  const rule = await prisma.priceRule.create({
    data: {
      id: newId(),
      courtId,
      dayType: body.dayType,
      startTime: body.startTime,
      endTime: body.endTime,
      pricePerHour: body.pricePerHour,
    },
  });
  await auditFromRequest(req, {
    action: "price_rule.create",
    entityType: "price_rule",
    entityId: rule.id,
    after: rule,
  });
  res.status(201).json({ data: rule });
});

courtsRouter.patch("/price-rules/:id", requireRole("admin"), async (req, res) => {
  const body = priceRuleInputSchema.partial().parse(req.body);
  const before = await prisma.priceRule.findUnique({ where: { id: String(req.params.id) } });
  if (!before || before.deletedAt) {
    throw new AppError("BOOKING_NOT_FOUND", { message: "Aturan harga tidak ditemukan." });
  }
  const merged = {
    courtId: body.courtId !== undefined ? body.courtId : before.courtId,
    dayType: body.dayType ?? before.dayType,
    startTime: body.startTime ?? before.startTime,
    endTime: body.endTime ?? before.endTime,
    pricePerHour: body.pricePerHour ?? before.pricePerHour,
  };
  await assertNoRuleOverlap({ ...merged, excludeId: before.id });
  const rule = await prisma.priceRule.update({
    where: { id: before.id },
    data: merged,
  });
  await auditFromRequest(req, {
    action: "price_rule.update",
    entityType: "price_rule",
    entityId: rule.id,
    before,
    after: rule,
  });
  res.json({ data: rule });
});

courtsRouter.delete("/price-rules/:id", requireRole("admin"), async (req, res) => {
  const before = await prisma.priceRule.findUnique({ where: { id: String(req.params.id) } });
  if (!before) throw new AppError("BOOKING_NOT_FOUND", { message: "Aturan harga tidak ditemukan." });
  const rule = await prisma.priceRule.update({
    where: { id: before.id },
    data: { deletedAt: new Date() },
  });
  await auditFromRequest(req, {
    action: "price_rule.delete",
    entityType: "price_rule",
    entityId: rule.id,
    before,
    after: { deletedAt: rule.deletedAt },
  });
  res.json({ data: { id: rule.id, deletedAt: rule.deletedAt } });
});

// ── Holidays ───────────────────────────────────────────────────────────────

courtsRouter.get("/holidays", requireRole("admin"), async (_req, res) => {
  const holidays = await prisma.holiday.findMany({ orderBy: { date: "asc" } });
  res.json({ data: holidays });
});

courtsRouter.post("/holidays", requireRole("admin"), async (req, res) => {
  const body = holidayInputSchema.parse(req.body);
  const date = new Date(`${body.date}T00:00:00.000Z`);
  const exists = await prisma.holiday.findUnique({ where: { date } });
  if (exists) {
    throw new AppError("VALIDATION_ERROR", { message: "Tanggal ini sudah ditandai libur." });
  }
  const holiday = await prisma.holiday.create({
    data: { id: newId(), date, name: body.name },
  });
  await auditFromRequest(req, {
    action: "holiday.create",
    entityType: "holiday",
    entityId: holiday.id,
    after: holiday,
  });
  res.status(201).json({ data: holiday });
});

courtsRouter.delete("/holidays/:id", requireRole("admin"), async (req, res) => {
  const holiday = await prisma.holiday.findUnique({ where: { id: String(req.params.id) } });
  if (!holiday) throw new AppError("BOOKING_NOT_FOUND", { message: "Hari libur tidak ditemukan." });
  await prisma.holiday.delete({ where: { id: holiday.id } });
  await auditFromRequest(req, {
    action: "holiday.delete",
    entityType: "holiday",
    entityId: holiday.id,
    before: holiday,
  });
  res.status(204).end();
});

// ── Closures ───────────────────────────────────────────────────────────────

courtsRouter.get("/closures", requireRole("admin"), async (req, res) => {
  const date = typeof req.query.date === "string" ? req.query.date : undefined;
  const closures = await prisma.closure.findMany({
    where: date ? { date: new Date(`${date}T00:00:00.000Z`) } : {},
    include: { court: { select: { id: true, name: true } } },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });
  res.json({ data: closures });
});

courtsRouter.post("/closures", requireRole("admin"), async (req, res) => {
  const body = closureInputSchema.parse(req.body);
  const venue = await getVenue();
  const date = new Date(`${body.date}T00:00:00.000Z`);
  const courtId = body.courtId ?? null;

  const dayBookings = await prisma.booking.findMany({
    where: {
      status: { in: ["pending_payment", "confirmed"] },
      startAt: {
        gte: venueDateStart(body.date, venue.timezone),
        lt: venueDateEnd(body.date, venue.timezone),
      },
      ...(courtId ? { courtId } : {}),
    },
    select: { id: true, code: true, startAt: true, endAt: true, court: { select: { name: true } } },
  });
  const conflicts = dayBookings.filter((booking) =>
    timeRangesOverlap(
      body.startTime,
      body.endTime,
      formatInTimeZone(booking.startAt, venue.timezone, "HH:mm"),
      formatInTimeZone(booking.endAt, venue.timezone, "HH:mm"),
    ),
  );
  if (conflicts.length > 0) {
    throw new AppError("CLOSURE_CONFLICT", {
      message: "Blokir bentrok dengan booking aktif.",
      details: conflicts.map((booking) => ({
        field: "booking",
        message: `${booking.code} · ${booking.court.name} · ${booking.startAt.toISOString()}`,
      })),
    });
  }

  const closure = await prisma.closure.create({
    data: {
      id: newId(),
      courtId,
      date,
      startTime: body.startTime,
      endTime: body.endTime,
      reason: body.reason,
      note: body.note ?? null,
      createdByUserId: req.auth!.user.id,
    },
    include: { court: true },
  });
  await auditFromRequest(req, {
    action: "closure.create",
    entityType: "closure",
    entityId: closure.id,
    after: closure,
  });
  res.status(201).json({ data: closure });
});

courtsRouter.delete("/closures/:id", requireRole("admin"), async (req, res) => {
  const closure = await prisma.closure.findUnique({ where: { id: String(req.params.id) } });
  if (!closure) throw new AppError("BOOKING_NOT_FOUND", { message: "Blokir tidak ditemukan." });
  await prisma.closure.delete({ where: { id: closure.id } });
  await auditFromRequest(req, {
    action: "closure.delete",
    entityType: "closure",
    entityId: closure.id,
    before: closure,
  });
  res.status(204).end();
});

// ── Venue settings ─────────────────────────────────────────────────────────

courtsRouter.get("/venue", requireRole("admin"), async (_req, res) => {
  const venue = await getVenue();
  res.json({ data: venue });
});

courtsRouter.patch("/venue", requireRole("admin"), async (req, res) => {
  const body = venueUpdateSchema.parse(req.body);
  const before = await getVenue();
  const openTime = body.openTime ?? before.openTime;
  const closeTime = body.closeTime ?? before.closeTime;
  const slotMinutes = body.slotMinutes ?? before.slotMinutes;

  const open = timeToMinutes(openTime);
  const close = timeToMinutes(closeTime);
  if (open >= close) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Jam tutup harus setelah jam buka.",
      details: [{ field: "closeTime", message: "Harus setelah jam buka" }],
    });
  }
  if (((close - open) * 60) % slotMinutes !== 0) {
    throw new AppError("VALIDATION_ERROR", {
      message: `Durasi operasional harus habis dibagi ${slotMinutes} menit.`,
      details: [{ field: "slotMinutes", message: "Tidak membagi habis jam operasional" }],
    });
  }

  const venue = await prisma.venue.update({ where: { id: before.id }, data: body });
  await auditFromRequest(req, {
    action: "venue.update",
    entityType: "venue",
    entityId: venue.id,
    before,
    after: venue,
  });
  res.json({ data: venue });
});

// Venue settings end here.
