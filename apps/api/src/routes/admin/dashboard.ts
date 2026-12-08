import { Router } from "express";
import { isValidDateISO, venueDateISO, type Dashboard } from "@arenaku/shared";
import { getVenue } from "../../services/venue.js";
import { getDashboard } from "../../services/dashboard.js";
import { getAdminSchedule } from "../../services/availability.js";

export const dashboardRouter = Router();

dashboardRouter.get("/dashboard", async (req, res) => {
  const date = typeof req.query.date === "string" ? req.query.date : undefined;
  if (date && !isValidDateISO(date)) {
    const venue = await getVenue();
    res.json({ data: await getDashboard(venueDateISO(new Date(), venue.timezone)) });
    return;
  }
  const data: Dashboard = await getDashboard(date);
  res.json({ data });
});

dashboardRouter.get("/schedule", async (req, res) => {
  const venue = await getVenue();
  const date =
    typeof req.query.date === "string" && isValidDateISO(req.query.date)
      ? req.query.date
      : venueDateISO(new Date(), venue.timezone);
  const courtId = typeof req.query.courtId === "string" ? req.query.courtId : undefined;
  const data = await getAdminSchedule(date, courtId);
  res.json({ data });
});
