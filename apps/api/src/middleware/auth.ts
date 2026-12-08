import type { NextFunction, Request, Response } from "express";
import { AppError } from "@arenaku/shared";
import type { Role } from "@arenaku/shared";
import { attachSession } from "../services/auth.js";
import { CSRF_COOKIE } from "../lib/cookies.js";
import { safeEqual } from "../lib/ids.js";

export async function attachAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const session = await attachSession(req);
    if (session) {
      req.auth = {
        user: {
          id: session.user.id,
          email: session.user.email,
          name: session.user.name,
          role: session.user.role as Role,
        },
        session: { id: session.id, csrfToken: session.csrfToken },
      };
    }
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    next(new AppError("UNAUTHORIZED"));
    return;
  }
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError("UNAUTHORIZED"));
      return;
    }
    if (!roles.includes(req.auth.user.role)) {
      next(new AppError("FORBIDDEN"));
      return;
    }
    next();
  };
}

/** Double-submit CSRF: header must match both the session and the non-HttpOnly cookie. */
export function csrfGuard(req: Request, _res: Response, next: NextFunction): void {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    next();
    return;
  }
  if (!req.auth) {
    next(new AppError("UNAUTHORIZED"));
    return;
  }
  const header = req.header("x-csrf-token") ?? "";
  const cookie = req.cookies?.[CSRF_COOKIE] as string | undefined;
  if (
    !header ||
    !cookie ||
    !safeEqual(header, req.auth.session.csrfToken) ||
    !safeEqual(cookie, req.auth.session.csrfToken)
  ) {
    next(new AppError("FORBIDDEN", { message: "Token keamanan tidak valid. Muat ulang halaman." }));
    return;
  }
  next();
}
