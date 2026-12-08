import { Router } from "express";
import { rateLimit } from "../../middleware/rate-limit.js";
import { processMidtransNotification } from "../../services/payments.js";
import { logger } from "../../lib/logger.js";

export const midtransWebhookRouter = Router();

midtransWebhookRouter.post(
  "/midtrans",
  rateLimit({ windowMs: 60_000, max: 120, key: (req) => `midtrans:${req.ip}` }),
  async (req, res) => {
    const result = await processMidtransNotification((req.body ?? {}) as Record<string, unknown>);
    logger.info({ result }, "midtrans webhook processed");
    res.json({ status: "ok" });
  },
);
