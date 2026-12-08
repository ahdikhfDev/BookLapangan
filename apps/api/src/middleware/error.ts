import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { isAppError } from "@arenaku/shared";
import { logger } from "../lib/logger.js";

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    error: {
      code: "BOOKING_NOT_FOUND",
      message: "Halaman atau data yang kamu cari tidak ditemukan.",
      requestId: req.requestId,
    },
  });
}

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) return;

  if (error instanceof ZodError) {
    res.status(422).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Periksa kembali data yang kamu isi.",
        details: error.issues.map((issue) => ({
          field: issue.path.join(".") || "body",
          message: issue.message,
        })),
        requestId: req.requestId,
      },
    });
    return;
  }

  if (isAppError(error)) {
    if (error.status >= 500) {
      logger.error(
        {
          requestId: req.requestId,
          route: `${req.method} ${req.path}`,
          errorCode: error.code,
          err: error,
        },
        "request failed",
      );
    }
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
        requestId: req.requestId,
      },
    });
    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      const target = String(error.meta?.target ?? "");
      const isSlot = target.includes("courtId") || target.includes("booking_slots");
      res.status(409).json({
        error: {
          code: isSlot ? "SLOT_UNAVAILABLE" : "VALIDATION_ERROR",
          message: isSlot
            ? "Slot baru saja diambil orang lain. Pilih jam lain."
            : "Data dengan nilai tersebut sudah ada.",
          requestId: req.requestId,
        },
      });
      return;
    }
    if (error.code === "P2025") {
      res.status(404).json({
        error: {
          code: "BOOKING_NOT_FOUND",
          message: "Data tidak ditemukan.",
          requestId: req.requestId,
        },
      });
      return;
    }
    if (error.code === "P2003") {
      res.status(409).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Data masih terhubung dengan data lain.",
          requestId: req.requestId,
        },
      });
      return;
    }
  }

  if (error instanceof SyntaxError && "body" in error) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Format JSON tidak valid.",
        requestId: req.requestId,
      },
    });
    return;
  }

  logger.error(
    {
      requestId: req.requestId,
      route: `${req.method} ${req.path}`,
      status: 500,
      errorCode: "INTERNAL_ERROR",
      err: error,
    },
    "unhandled error",
  );

  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Terjadi kesalahan di server. Coba lagi sebentar.",
      requestId: req.requestId,
    },
  });

  void _next;
}
