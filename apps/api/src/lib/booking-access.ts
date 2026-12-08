import type { Request } from "express";
import { AppError } from "@arenaku/shared";
import { BOOKING_COOKIE, verifyBookingGrant } from "./cookies.js";

export function requireBookingAccess(req: Request, code: string): void {
  const grant = req.cookies?.[BOOKING_COOKIE] as string | undefined;
  if (!verifyBookingGrant(grant, code)) {
    throw new AppError("FORBIDDEN", {
      message: "Verifikasi dulu dengan kode booking dan 4 digit terakhir nomor HP.",
    });
  }
}
