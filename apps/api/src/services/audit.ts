import { prisma, type DbClient } from "../lib/db.js";
import { newId } from "../lib/ids.js";
import { logger } from "../lib/logger.js";

interface AuditInput {
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
}

function serialize(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
}

export async function audit(input: AuditInput, db: DbClient = prisma): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        id: newId(),
        actorUserId: input.actorUserId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        beforeJson: serialize(input.before),
        afterJson: serialize(input.after),
        ip: input.ip ?? null,
        userAgent: input.userAgent?.slice(0, 255) ?? null,
      },
    });
  } catch (error) {
    logger.error({ err: error, action: input.action }, "failed to write audit log");
  }
}

export function auditFromRequest(
  req: { auth?: { user: { id: string } }; ip?: string; header: (name: string) => string | undefined },
  input: Omit<AuditInput, "actorUserId" | "ip" | "userAgent">,
  db: DbClient = prisma,
): Promise<void> {
  return audit(
    {
      ...input,
      actorUserId: req.auth?.user.id ?? null,
      ip: req.ip ?? null,
      userAgent: req.header("user-agent") ?? null,
    },
    db,
  );
}
