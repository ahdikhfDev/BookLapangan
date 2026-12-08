import { formatIDR } from "./money.js";
import { formatBookingScheduleID, formatDateID, formatTimeID } from "./date.js";

export interface WhatsAppTemplateData {
  venueName: string;
  customerName: string;
  bookingCode: string;
  courtName: string;
  startAt: Date;
  endAt: Date;
  totalPrice: number;
  depositAmount: number;
  paidAmount: number;
  remainingAmount: number;
  statusUrl: string;
  refundEligible?: boolean;
  timezone?: string;
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

function schedule(data: WhatsAppTemplateData): string {
  return formatBookingScheduleID(data.startAt, data.endAt, data.timezone ?? "Asia/Jakarta");
}

function shortDate(data: WhatsAppTemplateData): string {
  return formatDateID(data.startAt, data.timezone ?? "Asia/Jakarta");
}

function timeOf(data: WhatsAppTemplateData): string {
  return formatTimeID(data.startAt, data.timezone ?? "Asia/Jakarta");
}

function clampMessage(text: string): string {
  if (text.length <= 700) return text;
  return `${text.slice(0, 697)}...`;
}

export function bookingConfirmedMessage(data: WhatsAppTemplateData): string {
  return clampMessage(
    [
      `Halo ${firstName(data.customerName)}, booking kamu di ${data.venueName} sudah dikonfirmasi.`,
      "",
      `Kode: ${data.bookingCode}`,
      `Lapangan: ${data.courtName}`,
      `Jadwal: ${schedule(data)}`,
      `Total: ${formatIDR(data.totalPrice)}`,
      `DP dibayar: ${formatIDR(data.depositAmount)}`,
      `Sisa di venue: ${formatIDR(data.remainingAmount)}`,
      "",
      `Tunjukkan pesan ini saat datang. Batal/reschedule maksimal H-1 pukul 18.00.`,
      data.statusUrl,
    ].join("\n"),
  );
}

export function reminderH1Message(data: WhatsAppTemplateData): string {
  return clampMessage(
    [
      `Pengingat: besok kamu main di ${data.venueName}.`,
      "",
      `${data.bookingCode} · ${data.courtName}`,
      schedule(data),
      `Sisa pembayaran: ${formatIDR(data.remainingAmount)}`,
      "",
      `Datang 10 menit lebih awal. ${data.statusUrl}`,
    ].join("\n"),
  );
}

export function reminderH2Message(data: WhatsAppTemplateData): string {
  return clampMessage(
    [
      `2 jam lagi jadwal kamu di ${data.venueName}.`,
      "",
      `${data.bookingCode} · ${data.courtName} pukul ${timeOf(data)}`,
      `Sisa: ${formatIDR(data.remainingAmount)}`,
      "",
      `Sampai jumpa! ${data.statusUrl}`,
    ].join("\n"),
  );
}

export function bookingRescheduledMessage(data: WhatsAppTemplateData): string {
  return clampMessage(
    [
      `Jadwal booking ${data.bookingCode} sudah diubah.`,
      "",
      `Lapangan: ${data.courtName}`,
      `Jadwal baru: ${schedule(data)}`,
      `Sisa pembayaran: ${formatIDR(data.remainingAmount)}`,
      "",
      data.statusUrl,
    ].join("\n"),
  );
}

export function bookingCancelledMessage(data: WhatsAppTemplateData): string {
  const refundLine = data.refundEligible
    ? "DP akan dikembalikan dalam 1–3 hari kerja."
    : "DP tidak dapat dikembalikan sesuai kebijakan.";
  return clampMessage(
    [
      `Booking ${data.bookingCode} pada ${shortDate(data)} pukul ${timeOf(data)} sudah dibatalkan.`,
      "",
      refundLine,
      data.statusUrl,
    ].join("\n"),
  );
}

export function paymentReminderMessage(data: WhatsAppTemplateData & { holdUntil: Date }): string {
  return clampMessage(
    [
      `Booking ${data.bookingCode} belum dibayar. Slot ditahan sampai ${formatTimeID(data.holdUntil, data.timezone ?? "Asia/Jakarta")}.`,
      `Bayar: ${data.statusUrl}`,
    ].join("\n"),
  );
}

export function bookingExpiredMessage(data: WhatsAppTemplateData): string {
  return clampMessage(
    [
      `Slot untuk booking ${data.bookingCode} sudah dilepas karena pembayaran belum diterima.`,
      `Pesan lagi: ${data.statusUrl}`,
    ].join("\n"),
  );
}

export function renderTemplate(
  template: string,
  data: WhatsAppTemplateData & { holdUntil?: Date },
): string {
  switch (template) {
    case "booking_confirmed":
      return bookingConfirmedMessage(data);
    case "reminder_h1":
      return reminderH1Message(data);
    case "reminder_h2":
      return reminderH2Message(data);
    case "booking_rescheduled":
      return bookingRescheduledMessage(data);
    case "booking_cancelled":
      return bookingCancelledMessage(data);
    case "booking_expired":
      return bookingExpiredMessage(data);
    case "payment_reminder":
      return paymentReminderMessage({
        ...data,
        holdUntil: data.holdUntil ?? data.startAt,
      });
    default:
      throw new Error(`Unknown WhatsApp template: ${template}`);
  }
}
