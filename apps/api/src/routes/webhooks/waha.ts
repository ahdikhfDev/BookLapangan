import { Router } from "express";
import { maskPhone, normalizePhone } from "@arenaku/shared";
import { env, isProduction } from "../../env.js";
import { logger } from "../../lib/logger.js";
import { safeEqual } from "../../lib/ids.js";
import { prisma } from "../../lib/db.js";
import { sendText } from "../../integrations/waha.js";
import { markQueuedJobsSkipped } from "../../services/notifications.js";

export const wahaWebhookRouter = Router();

interface WahaPayload {
  event?: string;
  session?: string;
  payload?: {
    id?: string;
    from?: string;
    body?: string;
    ack?: number;
    fromMe?: boolean;
  };
}

wahaWebhookRouter.post("/waha", async (req, res) => {
  const secret = req.header("x-webhook-secret") ?? "";
  if (env.WAHA_WEBHOOK_SECRET) {
    if (!secret || !safeEqual(secret, env.WAHA_WEBHOOK_SECRET)) {
      res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Invalid secret" } });
      return;
    }
  } else if (isProduction) {
    res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Webhook secret not configured" } });
    return;
  }

  const body = (req.body ?? {}) as WahaPayload;
  const event = body.event ?? "";
  const payload = body.payload ?? {};

  if (event === "message" && payload.from && !payload.fromMe) {
    const phone = normalizePhone(payload.from.replace(/@c\.us$/i, ""));
    if (phone) {
      const text = (payload.body ?? "").trim().toUpperCase();
      if (text === "STOP" || text === "BERHENTI") {
        const customer = await prisma.customer.findUnique({ where: { phone } });
        if (customer) {
          await prisma.customer.update({
            where: { id: customer.id },
            data: { waOptOutAt: new Date() },
          });
          await markQueuedJobsSkipped(customer.id, "opt_out");
          await sendText({
            to: phone,
            text: "Baik, pengingat WhatsApp dimatikan. Kamu tetap bisa cek status booking di website venue.",
          }).catch(() => undefined);
          logger.info({ customerId: customer.id }, "customer opted out of whatsapp");
        }
      } else {
        logger.info({ from: maskPhone(phone), chars: payload.body?.length ?? 0 }, "inbound whatsapp ignored");
      }
    }
  }

  if (event === "message.ack" && payload.id) {
    const ack = Number(payload.ack ?? 0);
    await prisma.notificationJob.updateMany({
      where: { providerMessageId: payload.id },
      data: {
        ...(ack >= 1 ? { deliveredAt: new Date() } : {}),
        ...(ack >= 3 ? { readAt: new Date() } : {}),
      },
    });
  }

  res.json({ status: "ok" });
});
