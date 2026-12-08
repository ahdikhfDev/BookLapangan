/** Domain enums — these strings are the single source of truth across API, UI and DB. */

export const ROLES = ["admin", "staff"] as const;
export type Role = (typeof ROLES)[number];

export const DAY_TYPES = ["weekday", "weekend", "holiday"] as const;
export type DayType = (typeof DAY_TYPES)[number];

export const CLOSURE_REASONS = ["maintenance", "event", "private", "other"] as const;
export type ClosureReason = (typeof CLOSURE_REASONS)[number];

export const BOOKING_STATUSES = [
  "pending_payment",
  "confirmed",
  "completed",
  "cancelled",
  "expired",
  "no_show",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BOOKING_SOURCES = ["online", "walk_in", "phone", "whatsapp"] as const;
export type BookingSource = (typeof BOOKING_SOURCES)[number];

export const PAYMENT_PROVIDERS = ["midtrans", "manual"] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const PAYMENT_STATUSES = [
  "pending",
  "paid",
  "failed",
  "expired",
  "refunded",
  "partially_refunded",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const REFUND_STATUSES = ["requested", "approved", "rejected", "processed"] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

export const RESCHEDULE_STATUSES = ["requested", "approved", "rejected"] as const;
export type RescheduleStatus = (typeof RESCHEDULE_STATUSES)[number];

export const NOTIFICATION_STATUSES = [
  "queued",
  "sending",
  "sent",
  "failed",
  "skipped",
] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const NOTIFICATION_TEMPLATES = [
  "booking_confirmed",
  "reminder_h1",
  "reminder_h2",
  "booking_rescheduled",
  "booking_cancelled",
  "payment_reminder",
  "booking_expired",
] as const;
export type NotificationTemplate = (typeof NOTIFICATION_TEMPLATES)[number];

export const MANUAL_PAYMENT_METHODS = ["cash", "transfer", "qris_static", "other"] as const;
export type ManualPaymentMethod = (typeof MANUAL_PAYMENT_METHODS)[number];

export const LABELS: Record<string, string> = {
  // booking status
  pending_payment: "Menunggu DP",
  confirmed: "Terkonfirmasi",
  completed: "Selesai",
  cancelled: "Dibatalkan",
  expired: "Kedaluwarsa",
  no_show: "No-show",
  // payment status
  pending: "Menunggu",
  paid: "Lunas",
  failed: "Gagal",
  refunded: "Direfund",
  partially_refunded: "Direfund sebagian",
  // refund status
  requested: "Diminta",
  approved: "Disetujui",
  rejected: "Ditolak",
  processed: "Diproses",
  // reschedule
  // notification
  queued: "Dalam antrean",
  sending: "Mengirim",
  sent: "Terkirim",
  skipped: "Dilewati",
  // source
  online: "Online",
  walk_in: "Walk-in",
  phone: "Telepon",
  whatsapp: "WhatsApp",
  // day types
  weekday: "Weekday",
  weekend: "Weekend",
  holiday: "Hari Libur",
  // payment method
  cash: "Tunai",
  transfer: "Transfer",
  qris_static: "QRIS statis",
  other: "Lainnya",
  // closure
  maintenance: "Perawatan",
  event: "Acara",
  private: "Privat",
  // roles
  admin: "Admin",
  staff: "Staff",
  // notification templates
  booking_confirmed: "Konfirmasi booking",
  reminder_h1: "Pengingat H-1",
  reminder_h2: "Pengingat 2 jam",
  booking_rescheduled: "Jadwal diubah",
  booking_cancelled: "Booking dibatalkan",
  payment_reminder: "Pengingat pembayaran",
  booking_expired: "Slot dilepas",
};

export function label(value: string | null | undefined): string {
  if (!value) return "—";
  return LABELS[value] ?? value;
}
