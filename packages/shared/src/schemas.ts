import { z } from "zod";
import {
  BOOKING_SOURCES,
  CLOSURE_REASONS,
  DAY_TYPES,
  MANUAL_PAYMENT_METHODS,
  NOTIFICATION_TEMPLATES,
  ROLES,
} from "./constants.js";
import { isValidPhone, normalizePhone } from "./phone.js";

export const bookingCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/, "Kode booking tidak valid");

export const phoneSchema = z
  .string()
  .trim()
  .min(7, "Nomor HP terlalu pendek")
  .max(20, "Nomor HP terlalu panjang")
  .refine((value) => isValidPhone(value), "Nomor HP tidak valid")
  .transform((value) => normalizePhone(value) as string);

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(120)
  .email("Email tidak valid")
  .optional()
  .or(z.literal("").transform(() => undefined));

export const isoDateTimeSchema = z
  .string()
  .datetime({ offset: true, message: "Format tanggal/jam tidak valid" });

export const dateISOSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD");

export const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Format jam harus HH:MM");

export const createBookingSchema = z.object({
  courtId: z.string().min(1),
  startAt: isoDateTimeSchema,
  customer: z.object({
    name: z.string().trim().min(2, "Nama minimal 2 karakter").max(80, "Nama maksimal 80 karakter"),
    phone: phoneSchema,
    email: emailSchema,
  }),
  waConsent: z.boolean().default(false),
  termsAccepted: z.literal(true, {
    errorMap: () => ({ message: "Kamu harus menyetujui syarat booking" }),
  }),
});

export const lookupBookingSchema = z.object({
  code: bookingCodeSchema,
  phoneLast4: z.string().regex(/^\d{4}$/, "Masukkan 4 digit terakhir nomor HP"),
});

export const cancelBookingSchema = z.object({
  reason: z.string().trim().min(3, "Alasan minimal 3 karakter").max(280),
});

export const createRescheduleSchema = z.object({
  requestedCourtId: z.string().min(1),
  requestedStartAt: isoDateTimeSchema,
  reason: z.string().trim().max(280).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Email tidak valid"),
  password: z.string().min(1, "Password wajib diisi").max(200),
  remember: z.boolean().default(false),
});

export const manualBookingSchema = z.object({
  courtId: z.string().min(1),
  startAt: isoDateTimeSchema,
  customer: z.object({
    name: z.string().trim().min(2).max(80),
    phone: phoneSchema,
    email: emailSchema,
  }),
  source: z.enum(BOOKING_SOURCES).default("walk_in"),
  payment: z.object({
    mode: z.enum(["unpaid", "deposit_paid", "paid_full"]),
    amount: z.number().int().positive().optional(),
    method: z.enum(MANUAL_PAYMENT_METHODS).default("cash"),
    reference: z.string().trim().max(64).optional(),
    note: z.string().trim().max(280).optional(),
  }),
  overridePrice: z.number().int().positive().nullable().optional(),
  overrideReason: z.string().trim().max(280).optional(),
  sendWa: z.boolean().default(false),
  waConsent: z.boolean().default(false),
});

export const bookingStatusActionSchema = z.object({
  action: z.enum(["confirm", "complete", "no_show", "cancel"]),
  reason: z.string().trim().max(280).optional(),
  refund: z.boolean().optional(),
  overrideReason: z.string().trim().min(10).max(280).optional(),
});

export const manualPaymentSchema = z.object({
  type: z.enum(["deposit", "settlement"]),
  method: z.enum(MANUAL_PAYMENT_METHODS),
  amount: z.number().int().positive(),
  reference: z.string().trim().max(64).optional().nullable(),
  note: z.string().trim().max(280).optional().nullable(),
  overpaid: z.boolean().default(false),
  overpaidReason: z.string().trim().max(280).optional(),
});

export const createRefundSchema = z.object({
  amount: z.number().int().positive(),
  reason: z.string().trim().min(3).max(280),
});

export const refundActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), note: z.string().trim().max(280).optional() }),
  z.object({
    action: z.literal("reject"),
    note: z.string().trim().min(3).max(280),
  }),
  z.object({
    action: z.literal("process"),
    providerRefundId: z.string().trim().min(1).max(120),
    note: z.string().trim().max(280).optional(),
  }),
]);

export const rescheduleRejectSchema = z.object({
  reason: z.string().trim().min(3).max(280),
});

export const notificationRetrySchema = z.object({
  template: z.enum(NOTIFICATION_TEMPLATES).optional(),
});

export const courtInputSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(280).optional().nullable(),
  photoUrl: z
    .string()
    .trim()
    .max(500)
    .url("URL foto tidak valid")
    .refine((value) => value.startsWith("https://"), "URL foto harus https")
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  basePricePerHour: z.number().int().positive().max(100_000_000),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(999).default(0),
});

export const priceRuleInputSchema = z.object({
  courtId: z.string().min(1).nullable().optional(),
  dayType: z.enum(DAY_TYPES),
  startTime: timeSchema,
  endTime: timeSchema,
  pricePerHour: z.number().int().positive().max(100_000_000),
});

export const holidayInputSchema = z.object({
  date: dateISOSchema,
  name: z.string().trim().min(2).max(80),
});

export const closureInputSchema = z
  .object({
    courtId: z.string().min(1).nullable().optional(),
    date: dateISOSchema,
    startTime: timeSchema,
    endTime: timeSchema,
    reason: z.enum(CLOSURE_REASONS),
    note: z.string().trim().max(280).optional().nullable(),
  })
  .refine((value) => value.startTime < value.endTime, {
    message: "Jam selesai harus setelah jam mulai",
    path: ["endTime"],
  });

export const venueUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  address: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(30).optional(),
  openTime: timeSchema.optional(),
  closeTime: timeSchema.optional(),
  slotMinutes: z.union([z.literal(30), z.literal(60)]).optional(),
  depositPercent: z.number().int().min(0).max(100).optional(),
  cancelCutoffHours: z.number().int().min(0).max(168).optional(),
  reminderH1Time: timeSchema.optional(),
  reminderH2Enabled: z.boolean().optional(),
  reminderExpiredEnabled: z.boolean().optional(),
  termsText: z.string().max(20_000).optional(),
});

export const customerUpdateSchema = z.object({
  notes: z.string().trim().max(500).optional().nullable(),
  waOptOut: z.boolean().optional(),
});

export const userCreateSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(2).max(80),
  role: z.enum(ROLES),
  password: z.string().min(12, "Password minimal 12 karakter").max(200),
});

export const userUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type ManualBookingInput = z.infer<typeof manualBookingSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
