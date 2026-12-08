import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express, { type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { logger } from "./lib/logger.js";
import { prisma } from "./lib/db.js";
import { requestId } from "./middleware/request-id.js";
import { errorHandler, notFoundHandler } from "./middleware/error.js";
import { publicRouter } from "./routes/public/index.js";
import { adminRouter } from "./routes/admin/index.js";
import { midtransWebhookRouter } from "./routes/webhooks/midtrans.js";
import { wahaWebhookRouter } from "./routes/webhooks/waha.js";
import { internalRouter } from "./routes/internal/jobs.js";
import { isProduction } from "./env.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  if (isProduction) app.set("trust proxy", 1);

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as Request).requestId,
      serializers: {
        req: (req) => ({
          id: (req as unknown as Request).id,
          method: req.method,
          path: (req.url ?? "").split("?")[0],
          remoteAddress: req.remoteAddress,
        }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
      customLogLevel: (_req, res, error) => {
        if (error || res.statusCode >= 500) return "error";
        if (res.statusCode >= 400) return "warn";
        return "info";
      },
    }),
  );

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", "https:", "data:"],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
          scriptSrc: ["'self'"],
          connectSrc: [
            "'self'",
            "https://app.midtrans.com",
            "https://app.sandbox.midtrans.com",
          ],
          frameSrc: ["'self'", "https://app.midtrans.com", "https://app.sandbox.midtrans.com"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: "cross-origin" },
      hsts: isProduction ? { maxAge: 15_552_000, includeSubDomains: true } : false,
    }),
  );

  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  app.get("/api/health", async (_req: Request, res: Response) => {
    let db = "ok";
    try {
      await prisma.$queryRawUnsafe("SELECT 1");
    } catch {
      db = "error";
    }
    res.status(db === "ok" ? 200 : 503).json({
      data: {
        status: db === "ok" ? "ok" : "degraded",
        db,
        version: "0.1.0",
        time: new Date().toISOString(),
      },
    });
  });

  app.use("/api/public", publicRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/webhooks", midtransWebhookRouter);
  app.use("/api/webhooks", wahaWebhookRouter);
  app.use("/api/internal", internalRouter);
  app.use("/api", notFoundHandler);

  const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));
  if (existsSync(webDist)) {
    app.use(express.static(webDist, { index: false, maxAge: "1h" }));
    app.use((req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") {
        next();
        return;
      }
      if (!req.accepts("html")) {
        next();
        return;
      }
      res.sendFile("index.html", { root: webDist });
    });
  } else {
    app.get("/", (_req, res) => {
      res.json({
        data: {
          name: "Arenaku API",
          message: "API berjalan. Web app tersedia lewat Vite di mode development.",
        },
      });
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
