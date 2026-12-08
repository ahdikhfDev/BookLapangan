import { Router } from "express";
import { attachAuth, csrfGuard, requireAuth } from "../../middleware/auth.js";
import { rateLimit } from "../../middleware/rate-limit.js";
import { authRouter } from "./auth.js";
import { dashboardRouter } from "./dashboard.js";
import { bookingsRouter } from "./bookings.js";
import { paymentsRouter } from "./payments.js";
import { refundsRouter } from "./refunds.js";
import { reschedulesRouter } from "./reschedules.js";
import { courtsRouter } from "./courts.js";
import { customersRouter } from "./customers.js";
import { notificationsRouter } from "./notifications.js";
import { reportsRouter } from "./reports.js";
import { usersRouter } from "./users.js";

export const adminRouter = Router();

adminRouter.use("/auth", authRouter);
adminRouter.use(attachAuth, requireAuth);
adminRouter.use(
  rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    key: (req) => `admin:${req.auth?.user.id ?? req.ip}`,
  }),
);
adminRouter.use(csrfGuard);

adminRouter.use("/", dashboardRouter);
adminRouter.use("/bookings", bookingsRouter);
adminRouter.use("/", paymentsRouter);
adminRouter.use("/", refundsRouter);
adminRouter.use("/", reschedulesRouter);
adminRouter.use("/", courtsRouter);
adminRouter.use("/", customersRouter);
adminRouter.use("/", notificationsRouter);
adminRouter.use("/", reportsRouter);
adminRouter.use("/", usersRouter);
