import { hmac, safeEqual } from "./ids.js";
import { env, isProduction } from "../env.js";

export const SESSION_COOKIE = "arenaku_session";
export const CSRF_COOKIE = "arenaku_csrf";
export const BOOKING_COOKIE = "booking_access";

interface BookingGrant {
  code: string;
  exp: number;
}

export function signBookingGrant(code: string, hours = 24): string {
  const payload: BookingGrant = { code, exp: Date.now() + hours * 60 * 60 * 1000 };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${hmac(encoded, env.SESSION_SECRET)}`;
}

export function verifyBookingGrant(value: string | undefined, code: string): boolean {
  if (!value) return false;
  const [encoded, signature] = value.split(".");
  if (!encoded || !signature) return false;
  const expected = hmac(encoded, env.SESSION_SECRET);
  if (!safeEqual(signature, expected)) return false;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString()) as BookingGrant;
    return payload.code === code && payload.exp > Date.now();
  } catch {
    return false;
  }
}

const baseCookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: isProduction,
  path: "/",
};

export function sessionCookieOptions(maxAgeMs: number) {
  return { ...baseCookie, maxAge: maxAgeMs };
}

export function csrfCookieOptions(maxAgeMs: number) {
  return { ...baseCookie, httpOnly: false, maxAge: maxAgeMs };
}

export function bookingCookieOptions() {
  return { ...baseCookie, maxAge: 24 * 60 * 60 * 1000 };
}

export function clearCookieOptions() {
  return { ...baseCookie, maxAge: 0 };
}
