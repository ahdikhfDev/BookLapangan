import { PrismaClient, Prisma } from "@prisma/client";
import { logger } from "./logger.js";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["warn", "error"]
        : process.env.NODE_ENV === "test"
          ? []
          : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

let initialized = false;

/** WAL + busy timeout + foreign keys. Safe to call repeatedly. */
export async function initDatabase(): Promise<void> {
  if (initialized) return;
  await prisma.$queryRawUnsafe("PRAGMA journal_mode=WAL;");
  await prisma.$queryRawUnsafe("PRAGMA busy_timeout=5000;");
  await prisma.$queryRawUnsafe("PRAGMA foreign_keys=ON;");
  initialized = true;
}

export type Tx = Prisma.TransactionClient;
export type DbClient = PrismaClient | Tx;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isBusyError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2034") return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("SQLITE_BUSY") ||
    message.includes("database is locked") ||
    message.includes("Timed out fetching a new connection") ||
    message.includes("Transaction API error") && message.includes("timeout")
  );
}

/**
 * SQLite serializes writes. Prisma does not expose BEGIN IMMEDIATE, so we use
 * an interactive transaction plus unique constraints and retry on lock errors.
 */
export async function withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const delays = [50, 150, 400];
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(fn, { maxWait: 5000, timeout: 15_000 });
    } catch (error) {
      lastError = error;
      if (!isBusyError(error) || attempt === delays.length - 1) break;
      logger.warn({ attempt: attempt + 1 }, "database busy, retrying transaction");
      await sleep(delays[attempt] ?? 400);
    }
  }
  throw lastError;
}
