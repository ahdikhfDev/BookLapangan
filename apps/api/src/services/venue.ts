import { AppError } from "@arenaku/shared";
import { prisma } from "../lib/db.js";

export async function getVenue() {
  const venue = await prisma.venue.findFirst();
  if (!venue) {
    throw new AppError("INTERNAL_ERROR", {
      message: "Venue belum dikonfigurasi. Jalankan seed terlebih dahulu.",
    });
  }
  return venue;
}
