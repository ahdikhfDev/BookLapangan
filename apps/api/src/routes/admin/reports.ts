import { Router } from "express";
import {
  isValidDateISO,
  paginationSchema,
  venueDateISO,
  type AuditEntry,
  type OccupancyReport,
  type RevenueReport,
} from "@arenaku/shared";
import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/db.js";
import { requireRole } from "../../middleware/auth.js";
import { getOccupancyReport, getRevenueReport } from "../../services/reports.js";
import { getVenue } from "../../services/venue.js";

export const reportsRouter = Router();

function resolveRange(from?: string, to?: string): { from: string; to: string } {
  const now = new Date();
  const defaultTo = venueDateISO(now, "Asia/Jakarta");
  const defaultFrom = `${defaultTo.slice(0, 7)}-01`;
  return {
    from: from && isValidDateISO(from) ? from : defaultFrom,
    to: to && isValidDateISO(to) ? to : defaultTo,
  };
}

reportsRouter.get("/reports/revenue", requireRole("admin"), async (req, res) => {
  const range = resolveRange(
    typeof req.query.from === "string" ? req.query.from : undefined,
    typeof req.query.to === "string" ? req.query.to : undefined,
  );
  const report = await getRevenueReport(range.from, range.to);
  if (req.query.groupBy === "month") {
    const months = new Map<string, RevenueReport["daily"][number]>();
    for (const row of report.daily) {
      const key = row.date.slice(0, 7);
      const existing = months.get(key) ?? {
        date: key,
        revenue: 0,
        refunds: 0,
        net: 0,
        bookings: 0,
      };
      existing.revenue += row.revenue;
      existing.refunds += row.refunds;
      existing.net += row.net;
      existing.bookings += row.bookings;
      months.set(key, existing);
    }
    report.daily = [...months.values()];
  }
  res.json({ data: report });
});

reportsRouter.get("/reports/occupancy", requireRole("admin"), async (req, res) => {
  const range = resolveRange(
    typeof req.query.from === "string" ? req.query.from : undefined,
    typeof req.query.to === "string" ? req.query.to : undefined,
  );
  const report: OccupancyReport = await getOccupancyReport(range.from, range.to);
  res.json({ data: report });
});

reportsRouter.get("/audit-logs", requireRole("admin"), async (req, res) => {
  const pagination = paginationSchema.parse(req.query);
  const venue = await getVenue();
  void venue;
  const where: Prisma.AuditLogWhereInput = {};
  if (typeof req.query.entityType === "string" && req.query.entityType) {
    where.entityType = req.query.entityType;
  }
  if (typeof req.query.action === "string" && req.query.action) {
    where.action = { contains: req.query.action };
  }
  if (typeof req.query.from === "string" && isValidDateISO(req.query.from)) {
    where.createdAt = { ...(where.createdAt as object), gte: new Date(`${req.query.from}T00:00:00.000Z`) };
  }
  if (typeof req.query.to === "string" && isValidDateISO(req.query.to)) {
    where.createdAt = { ...(where.createdAt as object), lte: new Date(`${req.query.to}T23:59:59.999Z`) };
  }

  const [total, rows] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      include: { actor: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      skip: (pagination.page - 1) * pagination.limit,
      take: pagination.limit,
    }),
  ]);

  const data: AuditEntry[] = rows.map((row) => ({
    id: row.id,
    actorName: row.actor?.name ?? "Sistem",
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    beforeJson: row.beforeJson,
    afterJson: row.afterJson,
    ip: row.ip,
    createdAt: row.createdAt.toISOString(),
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
