/** Closed error catalog for the MVP (docs/12). */
export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "INVALID_CREDENTIALS",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "BOOKING_NOT_FOUND",
  "PAYMENT_NOT_FOUND",
  "SLOT_UNAVAILABLE",
  "BOOKING_EXPIRED",
  "BOOKING_NOT_CANCELLABLE",
  "RESCHEDULE_NOT_ALLOWED",
  "REFUND_EXCEEDS_PAYMENT",
  "PAYMENT_AMOUNT_MISMATCH",
  "PAYMENT_ALREADY_PROCESSED",
  "HOLD_LIMIT_REACHED",
  "RATE_LIMITED",
  "CLOSURE_CONFLICT",
  "COURT_HAS_ACTIVE_BOOKINGS",
  "PRICE_RULE_OVERLAP",
  "PAYMENT_PROVIDER_UNAVAILABLE",
  "WHATSAPP_UNAVAILABLE",
  "DATABASE_BUSY",
  "INTERNAL_ERROR",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const ERROR_MESSAGES: Record<string, string> = {
  VALIDATION_ERROR: "Periksa kembali data yang kamu isi.",
  INVALID_CREDENTIALS: "Email atau password salah.",
  UNAUTHORIZED: "Kamu perlu masuk terlebih dahulu.",
  FORBIDDEN: "Kamu tidak punya akses ke halaman ini.",
  BOOKING_NOT_FOUND: "Kode booking atau 4 digit HP salah.",
  PAYMENT_NOT_FOUND: "Data pembayaran tidak ditemukan.",
  SLOT_UNAVAILABLE: "Slot baru saja diambil orang lain. Pilih jam lain.",
  BOOKING_EXPIRED: "Waktu penahanan slot sudah habis. Slot sudah dilepas.",
  BOOKING_NOT_CANCELLABLE: "Booking ini tidak bisa dibatalkan lagi.",
  RESCHEDULE_NOT_ALLOWED: "Reschedule tidak diizinkan untuk booking ini.",
  REFUND_EXCEEDS_PAYMENT: "Total refund melebihi nominal pembayaran.",
  PAYMENT_AMOUNT_MISMATCH: "Nominal pembayaran tidak cocok.",
  PAYMENT_ALREADY_PROCESSED: "Pembayaran ini sudah diproses.",
  HOLD_LIMIT_REACHED: "Batas penahanan slot tercapai. Selesaikan pembayaran sebelumnya.",
  RATE_LIMITED: "Terlalu banyak percobaan. Coba lagi beberapa saat lagi.",
  CLOSURE_CONFLICT: "Blokir bentrok dengan booking aktif.",
  COURT_HAS_ACTIVE_BOOKINGS: "Lapangan masih punya booking aktif.",
  PRICE_RULE_OVERLAP: "Rentang harga tumpang tindih dengan aturan lain.",
  PAYMENT_PROVIDER_UNAVAILABLE: "Pembayaran online sedang gangguan. Coba lagi atau hubungi venue.",
  WHATSAPP_UNAVAILABLE: "WhatsApp sedang tidak tersedia.",
  DATABASE_BUSY: "Server sedang sibuk. Coba lagi sebentar.",
  INTERNAL_ERROR: "Terjadi kesalahan di server. Coba lagi sebentar.",
};

export class AppError extends Error {
  code: ErrorCode;
  status: number;
  details?: Array<{ field: string; message: string }>;

  constructor(
    code: ErrorCode,
    options?: {
      message?: string;
      status?: number;
      details?: Array<{ field: string; message: string }>;
    },
  ) {
    super(options?.message ?? ERROR_MESSAGES[code] ?? "Terjadi kesalahan.");
    this.name = "AppError";
    this.code = code;
    this.status = options?.status ?? defaultStatus(code);
    this.details = options?.details;
  }
}

function defaultStatus(code: ErrorCode): number {
  switch (code) {
    case "VALIDATION_ERROR":
    case "PRICE_RULE_OVERLAP":
      return 422;
    case "INVALID_CREDENTIALS":
    case "UNAUTHORIZED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "BOOKING_NOT_FOUND":
    case "PAYMENT_NOT_FOUND":
      return 404;
    case "RATE_LIMITED":
    case "HOLD_LIMIT_REACHED":
      return 429;
    case "PAYMENT_PROVIDER_UNAVAILABLE":
    case "WHATSAPP_UNAVAILABLE":
    case "DATABASE_BUSY":
      return 503;
    case "INTERNAL_ERROR":
      return 500;
    default:
      return 409;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
