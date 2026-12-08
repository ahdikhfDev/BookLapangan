import { Router } from "express";
import { AppError, loginSchema } from "@arenaku/shared";
import { prisma } from "../../lib/db.js";
import { attachAuth, csrfGuard, requireAuth } from "../../middleware/auth.js";
import { rateLimit } from "../../middleware/rate-limit.js";
import { audit } from "../../services/audit.js";
import {
  createSession,
  login,
} from "../../services/auth.js";
import {
  CSRF_COOKIE,
  SESSION_COOKIE,
  clearCookieOptions,
  csrfCookieOptions,
  sessionCookieOptions,
} from "../../lib/cookies.js";

export const authRouter = Router();

authRouter.post(
  "/login",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    key: (req) => `login:${req.ip}:${String((req.body as { email?: string })?.email ?? "")}`,
  }),
  async (req, res) => {
    const body = loginSchema.parse(req.body);
    const result = await login(body.email, body.password);
    if (!result.ok) {
      await audit({
        action: "auth.login.failed",
        entityType: "user",
        entityId: "unknown",
        after: { email: body.email },
        ip: req.ip,
        userAgent: req.header("user-agent"),
      });
      throw new AppError("INVALID_CREDENTIALS");
    }

    const session = await createSession(result.user.id, body.remember, req);
    res.cookie(SESSION_COOKIE, session.token, sessionCookieOptions(session.maxAgeMs));
    res.cookie(CSRF_COOKIE, session.csrfToken, csrfCookieOptions(session.maxAgeMs));

    await audit({
      actorUserId: result.user.id,
      action: "auth.login",
      entityType: "user",
      entityId: result.user.id,
      ip: req.ip,
      userAgent: req.header("user-agent"),
    });

    res.json({
      data: {
        user: {
          id: result.user.id,
          name: result.user.name,
          email: result.user.email,
          role: result.user.role,
        },
        csrfToken: session.csrfToken,
      },
    });
  },
);

authRouter.get("/me", attachAuth, requireAuth, async (req, res) => {
  if (!req.auth) throw new AppError("UNAUTHORIZED");
  const session = await prisma.session.findUnique({ where: { id: req.auth.session.id } });
  if (!session) throw new AppError("UNAUTHORIZED");
  const maxAge = Math.max(60_000, session.expiresAt.getTime() - Date.now());
  res.cookie(CSRF_COOKIE, req.auth.session.csrfToken, csrfCookieOptions(maxAge));
  res.json({
    data: { user: req.auth.user, csrfToken: req.auth.session.csrfToken },
  });
});

authRouter.post("/logout", attachAuth, requireAuth, csrfGuard, async (req, res) => {
  if (!req.auth) throw new AppError("UNAUTHORIZED");
  await prisma.session.delete({ where: { id: req.auth.session.id } }).catch(() => undefined);
  await audit({
    actorUserId: req.auth.user.id,
    action: "auth.logout",
    entityType: "user",
    entityId: req.auth.user.id,
    ip: req.ip,
    userAgent: req.header("user-agent"),
  });
  res.clearCookie(SESSION_COOKIE, clearCookieOptions());
  res.clearCookie(CSRF_COOKIE, clearCookieOptions());
  res.status(204).end();
});
