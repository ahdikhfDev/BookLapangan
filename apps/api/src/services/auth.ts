import { Algorithm, hash, verify } from "@node-rs/argon2";
import type { Request } from "express";
import { prisma } from "../lib/db.js";
import { newId, randomToken, sha256 } from "../lib/ids.js";
import { env, isProduction } from "../env.js";
import { AppError } from "@arenaku/shared";

const HASH_OPTIONS = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
};

const DEFAULT_PASSWORDS = new Set([
  "arenaku-admin-2026",
  "arenaku-staff-2026",
  "password",
  "password123",
  "admin123456789",
]);

export async function hashPassword(password: string): Promise<string> {
  return hash(password, HASH_OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

export function assertSeedPasswordSafe(password: string): void {
  if (isProduction && (DEFAULT_PASSWORDS.has(password) || password.length < 12)) {
    throw new Error(
      "SEED_ADMIN_PASSWORD must be changed to a strong, non-default password in production.",
    );
  }
}

export interface CreatedSession {
  token: string;
  csrfToken: string;
  expiresAt: Date;
  maxAgeMs: number;
}

export async function createSession(
  userId: string,
  remember: boolean,
  req: Request,
): Promise<CreatedSession> {
  const token = randomToken(32);
  const csrfToken = randomToken(32);
  const maxAgeMs = remember ? 30 * 24 * 60 * 60 * 1000 : 8 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + maxAgeMs);

  await prisma.session.create({
    data: {
      id: newId(),
      userId,
      tokenHash: sha256(token),
      csrfToken,
      expiresAt,
      ip: req.ip ?? null,
      userAgent: req.header("user-agent")?.slice(0, 255) ?? null,
    },
  });

  // Keep at most five active sessions per user; drop the least recently used.
  const sessions = await prisma.session.findMany({
    where: { userId },
    orderBy: { lastUsedAt: "desc" },
    select: { id: true },
  });
  if (sessions.length > 5) {
    await prisma.session.deleteMany({
      where: { id: { in: sessions.slice(5).map((session) => session.id) } },
    });
  }

  return { token, csrfToken, expiresAt, maxAgeMs };
}

export async function attachSession(req: Request) {
  const token = req.cookies?.["arenaku_session"] as string | undefined;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (!session) return null;

  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }

  // Idle timeout is 8h regardless of remember-me lifetime.
  if (Date.now() - session.lastUsedAt.getTime() > 8 * 60 * 60 * 1000) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }

  if (!session.user.isActive) return null;

  if (Date.now() - session.lastUsedAt.getTime() > 5 * 60 * 1000) {
    await prisma.session
      .update({ where: { id: session.id }, data: { lastUsedAt: new Date() } })
      .catch(() => undefined);
  }

  return session;
}

export async function login(email: string, password: string): Promise<
  | {
      ok: true;
      user: { id: string; email: string; name: string; role: string; isActive: boolean };
    }
  | { ok: false }
> {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user || !user.isActive) return { ok: false };
  const valid = await verifyPassword(user.passwordHash, password);
  if (!valid) return { ok: false };
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return { ok: true, user };
}

export function assertStrongPassword(password: string): void {
  if (password.length < 12) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Password minimal 12 karakter.",
      details: [{ field: "password", message: "Minimal 12 karakter" }],
    });
  }
  if (DEFAULT_PASSWORDS.has(password)) {
    throw new AppError("VALIDATION_ERROR", {
      message: "Password terlalu umum. Pilih password lain.",
      details: [{ field: "password", message: "Password terlalu umum" }],
    });
  }
}

export function defaultAdminEmail(): string {
  return env.SEED_ADMIN_EMAIL;
}
