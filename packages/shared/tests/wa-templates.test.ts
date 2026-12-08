import { describe, expect, it } from "vitest";
import {
  bookingCancelledMessage,
  bookingConfirmedMessage,
  reminderH2Message,
  renderTemplate,
  type WhatsAppTemplateData,
} from "../src/wa-templates.js";

const data: WhatsAppTemplateData = {
  venueName: "Arenaku",
  customerName: "Budi Santoso",
  bookingCode: "7F3K9Q2M",
  courtName: "Lapangan A",
  startAt: new Date("2026-12-10T12:00:00.000Z"),
  endAt: new Date("2026-12-10T13:00:00.000Z"),
  totalPrice: 200000,
  depositAmount: 100000,
  paidAmount: 100000,
  remainingAmount: 100000,
  statusUrl: "https://arenaku.example/booking/7F3K9Q2M",
  timezone: "Asia/Jakarta",
};

describe("WhatsApp templates", () => {
  it("renders confirmation with all placeholders", () => {
    const text = bookingConfirmedMessage(data);
    expect(text).toContain("Budi");
    expect(text).toContain("7F3K9Q2M");
    expect(text).toContain("Lapangan A");
    expect(text).toContain("Kamis, 10 Desember 2026");
    expect(text).toContain("19.00–20.00");
    expect(text).toContain("Rp200.000");
    expect(text).toContain("Rp100.000");
    expect(text).not.toContain("undefined");
    expect(text.length).toBeLessThanOrEqual(700);
  });

  it("renders H-2 reminder and cancellation refund lines", () => {
    expect(reminderH2Message(data)).toContain("2 jam lagi");
    expect(bookingCancelledMessage({ ...data, refundEligible: true })).toContain(
      "dikembalikan",
    );
    expect(bookingCancelledMessage({ ...data, refundEligible: false })).toContain(
      "tidak dapat dikembalikan",
    );
  });

  it("fails loudly for unknown templates", () => {
    expect(() => renderTemplate("nope", data)).toThrow();
  });
});
