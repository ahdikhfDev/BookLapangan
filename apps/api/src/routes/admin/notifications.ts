import { Router } from "express";
import {
  AppError,
  NOTIFICATION_STATUSES,
  paginationSchema,
  type AdminNotification,
  type NotificationStatusInfo,
} from "@arenaku/shared";
import { prisma } from "../../lib/db.js";
import { requireRole } from "../../middleware/auth.js";
import { enqueueNotification } from "../../services/notifications.js";
import { getSessionStatus, isWhatsAppMock } from "../../integrations/waha.js";
import { env } from "../../env.js";
import { maskName } from "../../services/serializers.js";
import { logger } from "../../lib/logger.js";

export const notificationsRouter = Router();

notificationsRouter.get("/notifications", requireRole("admin"), async (req, res) => {
  const pagination = paginationSchema.parse(req.query);
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  const template = typeof req.query.template === "string" ? req.query.template : undefined;
  const where: Record<string, unknown> = {};
  if (status && NOTIFICATION_STATUSES.includes(status as never)) where.status = status;
  if (template) where.template = template;

  const [total, rows] = await Promise.all([
    prisma.notificationJob.count({ where }),
    prisma.notificationJob.findMany({
      where,
      include: { booking: { include: { customer: true } } },
      orderBy: { createdAt: "desc" },
      skip: (pagination.page - 1) * pagination.limit,
      take: pagination.limit,
    }),
  ]);

  const data: AdminNotification[] = rows.map((job) => ({
    id: job.id,
    bookingId: job.bookingId,
    bookingCode: job.booking.code,
    customerName: maskName(job.booking.customer.name),
    template: job.template as never,
    toPhone: job.toPhone,
    status: job.status as never,
    attempts: job.attempts,
    nextAttemptAt: job.nextAttemptAt?.toISOString() ?? null,
    lastError: job.lastError,
    sentAt: job.sentAt?.toISOString() ?? null,
    createdAt: job.createdAt.toISOString(),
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

notificationsRouter.get("/notifications/status", requireRole("admin"), async (_req, res) => {
  const status = await getSessionStatus(env.WAHA_SESSION);
  const data: NotificationStatusInfo = {
    provider: "WAHA",
    mode: isWhatsAppMock() ? "mock" : "live",
    session: env.WAHA_SESSION,
    status,
    lastCheckedAt: new Date().toISOString(),
    qrAvailable: !isWhatsAppMock() && status !== "WORKING",
  };
  res.json({ data });
});

notificationsRouter.get("/whatsapp/qr", requireRole("admin"), async (_req, res) => {
  if (isWhatsAppMock()) {
    throw new AppError("WHATSAPP_UNAVAILABLE", {
      message: "QR tidak tersedia dalam mode demo.",
    });
  }
  try {
    const response = await fetch(
      `${env.WAHA_BASE_URL.replace(/\/$/, "")}/api/sessions/${encodeURIComponent(
        env.WAHA_SESSION,
      )}/auth/qr`,
      {
        headers: env.WAHA_API_KEY ? { "X-Api-Key": env.WAHA_API_KEY } : {},
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!response.ok) {
      logger.warn({ status: response.status }, "failed to fetch waha qr");
      throw new AppError("WHATSAPP_UNAVAILABLE", {
        message: "Gagal mengambil QR dari WAHA. Periksa status sesi.",
      });
    }
    const contentType = response.headers.get("content-type") ?? "image/png";
    const buffer = Buffer.from(await response.arrayBuffer());
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "no-store");
    res.send(buffer);
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.warn({ err: error }, "waha qr request failed");
    throw new AppError("WHATSAPP_UNAVAILABLE");
  }
});

notificationsRouter.post("/notifications/:id/retry", requireRole("admin"), async (req, res) => {  const job = await prisma.notificationJob.findUnique({
    where: { id: String(req.params.id) },
    include: { booking: true },
  });
  if (!job) throw new AppError("BOOKING_NOT_FOUND", { message: "Job notifikasi tidak ditemukan." });
  const result = await enqueueNotification({
    bookingId: job.bookingId,
    template: job.template as never,
    dedupeKey: `retry:${Date.now()}`,
    force: true,
  });
  res.status(201).json({ data: result });
});
