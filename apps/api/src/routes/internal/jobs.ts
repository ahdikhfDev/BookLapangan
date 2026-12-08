import { Router } from "express";
import { env, isProduction } from "../../env.js";
import { safeEqual } from "../../lib/ids.js";
import { runWorkerOnce } from "../../jobs/worker.js";

export const internalRouter = Router();

internalRouter.post("/jobs/run", async (req, res) => {
  if (isProduction) {
    res.status(404).json({ error: { code: "BOOKING_NOT_FOUND", message: "Not found" } });
    return;
  }
  const secret = req.header("x-cron-secret") ?? "";
  if (!secret || !safeEqual(secret, env.CRON_SECRET)) {
    res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Invalid secret" } });
    return;
  }
  await runWorkerOnce();
  res.json({ data: { ok: true, ranAt: new Date().toISOString() } });
});
