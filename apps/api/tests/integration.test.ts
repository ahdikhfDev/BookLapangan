import { execSync } from "node:child_process";
import { existsSync, unlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import {
  addDaysISO,
  venueDateISO,
  venueDateTime,
} from "@arenaku/shared";
import { prisma, initDatabase } from "../src/lib/db.js";
import { newId, generateBookingCode } from "../src/lib/ids.js";
import { hashPassword } from "../src/services/auth.js";
import { createApp } from "../src/app.js";
import { expireHolds } from "../src/jobs/worker.js";
import { resetRateLimits } from "../src/middleware/rate-limit.js";
import { cancelBookingAsCustomer } from "../src/services/bookings.js";

const dbFile = fileURLToPath(new URL("../prisma/test.db", import.meta.url));
const TZ = "Asia/Jakarta";
const ADMIN_EMAIL = "test-admin@example.com";
const ADMIN_PASSWORD = "TestAdminPassword123!";
const STAFF_EMAIL = "test-staff@example.com";
const STAFF_PASSWORD = "TestStaffPassword123!";

const app = createApp();
let venueId = "";
let courtA = "";
let courtB = "";
let adminAgent: ReturnType<typeof request.agent>;
let adminCsrf = "";
let staffAgent: ReturnType<typeof request.agent>;

function today(): string {
  return venueDateISO(new Date(), TZ);
}

function datePlus(days: number): string {
  return addDaysISO(today(), days);
}

async function login(email: string, password: string) {
  resetRateLimits();
  const agent = request.agent(app);
  const response = await agent
    .post("/api/admin/auth/login")
    .send({ email, password, remember: false })
    .expect(200);
  return { agent, csrf: response.body.data.csrfToken as string };
}

async function createPublicBooking(input: {
  court: string;
  date: string;
  time: string;
  phone: string;
  name?: string;
  agent?: ReturnType<typeof request.agent>;
  idempotencyKey?: string;
}) {
  resetRateLimits();
  const agent = input.agent ?? request.agent(app);
  const response = await agent
    .post("/api/public/bookings")
    .set("Idempotency-Key", input.idempotencyKey ?? `test-${newId()}`)
    .send({
      courtId: input.court,
      startAt: venueDateTime(input.date, input.time, TZ).toISOString(),
      customer: {
        name: input.name ?? "Test Customer",
        phone: input.phone,
        email: "test@example.com",
      },
      waConsent: true,
      termsAccepted: true,
    });
  return { response, agent };
}

function signature(orderId: string, statusCode: string, grossAmount: string): string {
  return createHash("sha512")
    .update(`${orderId}${statusCode}${grossAmount}test-midtrans-server-key`)
    .digest("hex");
}

async function settleBooking(code: string) {
  const booking = await prisma.booking.findUniqueOrThrow({ where: { code } });
  const payment = await prisma.payment.findFirstOrThrow({
    where: { bookingId: booking.id, provider: "midtrans" },
  });
  const statusCode = "200";
  const gross = payment.amount.toFixed(2);
  const payload = {
    transaction_time: "2026-12-08 10:15:22",
    transaction_status: "settlement",
    transaction_id: `trx-${booking.code}`,
    status_code: statusCode,
    signature_key: signature(payment.providerOrderId as string, statusCode, gross),
    payment_type: "qris",
    order_id: payment.providerOrderId,
    gross_amount: gross,
    fraud_status: "accept",
    settlement_time: "2026-12-08 10:15:30",
  };
  const response = await request(app).post("/api/webhooks/midtrans").send(payload);
  return { response, booking, payment, payload };
}

beforeAll(async () => {
  for (const suffix of ["", "-wal", "-shm"]) {
    if (existsSync(`${dbFile}${suffix}`)) unlinkSync(`${dbFile}${suffix}`);
  }
  execSync("npx prisma migrate deploy", {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: "file:./test.db" },
    stdio: "pipe",
  });
  await initDatabase();

  const venue = await prisma.venue.create({
    data: {
      id: newId(),
      name: "Arenaku Test",
      address: "Jl. Test No. 1",
      phone: "021-000-000",
      timezone: TZ,
      openTime: "08:00",
      closeTime: "23:00",
      slotMinutes: 60,
      depositPercent: 50,
      cancelCutoffHours: 18,
      reminderH1Time: "09:00",
      termsText: "# Test",
    },
  });
  venueId = venue.id;

  const a = await prisma.court.create({
    data: {
      id: newId(),
      venueId,
      name: "Lapangan A",
      basePricePerHour: 150000,
      sortOrder: 1,
    },
  });
  const b = await prisma.court.create({
    data: {
      id: newId(),
      venueId,
      name: "Lapangan B",
      basePricePerHour: 150000,
      sortOrder: 2,
    },
  });
  courtA = a.id;
  courtB = b.id;

  await prisma.priceRule.createMany({
    data: [
      {
        id: newId(),
        courtId: null,
        dayType: "weekday",
        startTime: "08:00",
        endTime: "17:00",
        pricePerHour: 150000,
      },
      {
        id: newId(),
        courtId: null,
        dayType: "weekday",
        startTime: "17:00",
        endTime: "23:00",
        pricePerHour: 200000,
      },
      {
        id: newId(),
        courtId: null,
        dayType: "weekend",
        startTime: "08:00",
        endTime: "23:00",
        pricePerHour: 250000,
      },
      {
        id: newId(),
        courtId: null,
        dayType: "holiday",
        startTime: "08:00",
        endTime: "23:00",
        pricePerHour: 275000,
      },
    ],
  });

  await prisma.user.createMany({
    data: [
      {
        id: newId(),
        email: ADMIN_EMAIL,
        name: "Test Admin",
        role: "admin",
        passwordHash: await hashPassword(ADMIN_PASSWORD),
      },
      {
        id: newId(),
        email: STAFF_EMAIL,
        name: "Test Staff",
        role: "staff",
        passwordHash: await hashPassword(STAFF_PASSWORD),
      },
    ],
  });

  const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  adminAgent = admin.agent;
  adminCsrf = admin.csrf;
  adminAgent.set("X-CSRF-Token", adminCsrf);
  const staff = await login(STAFF_EMAIL, STAFF_PASSWORD);
  staffAgent = staff.agent;
  staffAgent.set("X-CSRF-Token", staff.csrf);
}, 60_000);

afterAll(async () => {
  await prisma.$disconnect();
});

describe("health and catalogue", () => {
  it("returns health with database status", async () => {
    const response = await request(app).get("/api/health").expect(200);
    expect(response.body.data.status).toBe("ok");
    expect(response.body.data.db).toBe("ok");
  });

  it("serves venue and courts without secrets", async () => {
    const venue = await request(app).get("/api/public/venue").expect(200);
    expect(venue.body.data.name).toBe("Arenaku Test");
    expect(venue.body.data.depositPercent).toBe(50);

    const courts = await request(app).get("/api/public/courts").expect(200);
    expect(courts.body.data).toHaveLength(2);
    expect(courts.body.data[0].startingPrice).toBe(150000);
  });

  it("returns 15 availability slots and never exposes customer data", async () => {
    const date = datePlus(1);
    const response = await request(app)
      .get("/api/public/availability")
      .query({ date })
      .expect(200);
    expect(response.body.data.courts).toHaveLength(2);
    expect(response.body.data.courts[0].slots).toHaveLength(15);
    const text = JSON.stringify(response.body);
    expect(text).not.toContain("@example.com");
    expect(text).not.toContain("6281234567890");
    expect(response.body.data.courts[0].slots[0]).toHaveProperty("status");
    expect(response.body.data.courts[0].slots[0].status).toBe("available");
  });

  it("rejects dates outside the 14-day window", async () => {
    const response = await request(app)
      .get("/api/public/availability")
      .query({ date: datePlus(30) })
      .expect(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("public booking engine", () => {
  it("creates booking, slot and payment in one transaction", async () => {
    const { response } = await createPublicBooking({
      court: courtA,
      date: datePlus(2),
      time: "19:00",
      phone: "6281110000001",
      name: "Budi Test",
    });
    expect(response.status).toBe(201);
    expect(response.body.data.status).toBe("pending_payment");
    expect(response.body.data.code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
    expect(response.body.data.totalPrice).toBe(200000);
    expect(response.body.data.depositAmount).toBe(100000);
    expect(response.body.data.remainingAmount).toBe(100000);

    const booking = await prisma.booking.findUniqueOrThrow({
      where: { code: response.body.data.code },
      include: { slots: true, payments: true },
    });
    expect(booking.slots).toHaveLength(1);
    expect(booking.payments).toHaveLength(1);
    expect(booking.payments[0]?.status).toBe("pending");
    expect(booking.payments[0]?.providerOrderId).toBe(`ARK-${booking.code}-1`);
  });

  it("replays the same idempotency key without creating a second booking", async () => {
    const key = `replay-${newId()}`;
    const first = await createPublicBooking({
      court: courtA,
      date: datePlus(2),
      time: "20:00",
      phone: "6281110000002",
      idempotencyKey: key,
    });
    expect(first.response.status).toBe(201);
    const second = await createPublicBooking({
      court: courtA,
      date: datePlus(2),
      time: "20:00",
      phone: "6281110000002",
      idempotencyKey: key,
      agent: first.agent,
    });
    expect(second.response.status).toBe(200);
    expect(second.response.body.data.code).toBe(first.response.body.data.code);
    expect(
      await prisma.booking.count({ where: { idempotencyKey: key } }),
    ).toBe(1);
  });

  it("lets only one of two parallel requests win the same slot", async () => {
    resetRateLimits();
    const startAt = venueDateTime(datePlus(2), "21:00", TZ).toISOString();
    const body = (phone: string) => ({
      courtId: courtB,
      startAt,
      customer: { name: "Race Test", phone },
      waConsent: false,
      termsAccepted: true,
    });
    const responses = await Promise.all([
      request(app)
        .post("/api/public/bookings")
        .set("Idempotency-Key", `race-a-${newId()}`)
        .send(body("6281110000003")),
      request(app)
        .post("/api/public/bookings")
        .set("Idempotency-Key", `race-b-${newId()}`)
        .send(body("6281110000004")),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(
      await prisma.bookingSlot.count({
        where: { courtId: courtB, startAt: new Date(startAt) },
      }),
    ).toBe(1);
  });

  it("ignores client-provided prices and rejects out-of-grid slots", async () => {
    resetRateLimits();
    const response = await request(app)
      .post("/api/public/bookings")
      .set("Idempotency-Key", `price-${newId()}`)
      .send({
        courtId: courtA,
        startAt: venueDateTime(datePlus(3), "09:00", TZ).toISOString(),
        customer: { name: "Price Test", phone: "6281110000005" },
        totalPrice: 1,
        depositAmount: 1,
        waConsent: false,
        termsAccepted: true,
      });
    expect(response.status).toBe(201);
    expect(response.body.data.totalPrice).toBe(150000);

    const invalid = await request(app)
      .post("/api/public/bookings")
      .set("Idempotency-Key", `grid-${newId()}`)
      .send({
        courtId: courtA,
        startAt: venueDateTime(datePlus(3), "09:30", TZ).toISOString(),
        customer: { name: "Grid Test", phone: "6281110000006" },
        waConsent: false,
        termsAccepted: true,
      });
    expect(invalid.status).toBe(422);
  });

  it("expires a hold and releases its slot", async () => {
    const { response } = await createPublicBooking({
      court: courtB,
      date: datePlus(3),
      time: "10:00",
      phone: "6281110000007",
    });
    expect(response.status).toBe(201);
    const booking = await prisma.booking.findUniqueOrThrow({
      where: { code: response.body.data.code },
    });
    const expiry = new Date((booking.holdUntil as Date).getTime() + 60_000);
    await expireHolds(expiry);
    const after = await prisma.booking.findUniqueOrThrow({
      where: { id: booking.id },
      include: { slots: true, payments: true },
    });
    expect(after.status).toBe("expired");
    expect(after.slots).toHaveLength(0);
    expect(after.payments[0]?.status).toBe("expired");
  });

  it("enforces a maximum of two active holds per phone", async () => {
    const phone = "6281110000008";
    const first = await createPublicBooking({
      court: courtA,
      date: datePlus(7),
      time: "10:00",
      phone,
    });
    const second = await createPublicBooking({
      court: courtA,
      date: datePlus(7),
      time: "11:00",
      phone,
    });
    const third = await createPublicBooking({
      court: courtA,
      date: datePlus(7),
      time: "12:00",
      phone,
    });
    expect(first.response.status).toBe(201);
    expect(second.response.status).toBe(201);
    expect(third.response.status).toBe(429);
    expect(third.response.body.error.code).toBe("HOLD_LIMIT_REACHED");
  });
});

describe("Midtrans webhook", () => {
  it("confirms booking exactly once for duplicate settlement events", async () => {
    const { response } = await createPublicBooking({
      court: courtB,
      date: datePlus(3),
      time: "19:00",
      phone: "6281110000010",
    });
    const code = response.body.data.code;
    const settled = await settleBooking(code);
    expect(settled.response.status).toBe(200);
    const booking = await prisma.booking.findUniqueOrThrow({ where: { code } });
    expect(booking.status).toBe("confirmed");
    expect(booking.paidAmount).toBe(100000);

    for (let index = 0; index < 2; index += 1) {
      await request(app)
        .post("/api/webhooks/midtrans")
        .send(settled.payload)
        .expect(200);
    }
    const after = await prisma.booking.findUniqueOrThrow({ where: { code } });
    expect(after.paidAmount).toBe(100000);
    expect(
      await prisma.paymentEvent.count({ where: { providerOrderId: settled.payment.providerOrderId as string } }),
    ).toBe(1);
  });

  it("rejects an invalid signature without changes", async () => {
    const { response } = await createPublicBooking({
      court: courtA,
      date: datePlus(4),
      time: "20:00",
      phone: "6281110000011",
    });
    const booking = await prisma.booking.findUniqueOrThrow({
      where: { code: response.body.data.code },
    });
    const payment = await prisma.payment.findFirstOrThrow({ where: { bookingId: booking.id } });
    const result = await request(app)
      .post("/api/webhooks/midtrans")
      .send({
        transaction_status: "settlement",
        transaction_id: "trx-invalid",
        status_code: "200",
        signature_key: "deadbeef",
        order_id: payment.providerOrderId,
        gross_amount: payment.amount.toFixed(2),
        fraud_status: "accept",
      });
    expect(result.status).toBe(401);
    const after = await prisma.booking.findUniqueOrThrow({ where: { code: booking.code } });
    expect(after.status).toBe("pending_payment");
    expect(after.paidAmount).toBe(0);
  });

  it("flags an amount mismatch for review", async () => {
    const { response } = await createPublicBooking({
      court: courtB,
      date: datePlus(4),
      time: "21:00",
      phone: "6281110000012",
    });
    const booking = await prisma.booking.findUniqueOrThrow({
      where: { code: response.body.data.code },
    });
    const payment = await prisma.payment.findFirstOrThrow({ where: { bookingId: booking.id } });
    const gross = (payment.amount + 1000).toFixed(2);
    const result = await request(app)
      .post("/api/webhooks/midtrans")
      .send({
        transaction_status: "settlement",
        transaction_id: "trx-mismatch",
        status_code: "200",
        signature_key: signature(payment.providerOrderId as string, "200", gross),
        order_id: payment.providerOrderId,
        gross_amount: gross,
        fraud_status: "accept",
      });
    expect(result.status).toBe(200);
    const afterPayment = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(afterPayment.needsReview).toBe(true);
    const afterBooking = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(afterBooking.status).toBe("pending_payment");
    expect(afterBooking.paidAmount).toBe(0);
  });
});

describe("booking lookup and cancellation", () => {
  it("requires the last four digits and grants access on success", async () => {
    const created = await createPublicBooking({
      court: courtA,
      date: datePlus(5),
      time: "19:00",
      phone: "6281110000020",
    });
    const code = created.response.body.data.code;
    const anonymous = request.agent(app);
    const wrong = await anonymous
      .post("/api/public/bookings/lookup")
      .send({ code, phoneLast4: "0000" })
      .expect(404);
    expect(wrong.body.error.code).toBe("BOOKING_NOT_FOUND");

    await anonymous
      .post("/api/public/bookings/lookup")
      .send({ code, phoneLast4: "0020" })
      .expect(200);
    const detail = await anonymous.get(`/api/public/bookings/${code}`).expect(200);
    expect(detail.body.data.code).toBe(code);
  });

  it("creates a refund request for an eligible cancellation and blocks over-refund", async () => {
    const created = await createPublicBooking({
      court: courtB,
      date: datePlus(3),
      time: "20:00",
      phone: "6281110000021",
    });
    const code = created.response.body.data.code;
    await settleBooking(code);
    const booking = await prisma.booking.findUniqueOrThrow({
      where: { code },
      include: { payments: true },
    });
    const payment = booking.payments[0]!;

    await adminAgent
      .post(`/api/admin/payments/${payment.id}/refunds`)
      .send({ amount: payment.amount + 1, reason: "Too much" })
      .expect(409);

    await created.agent
      .post(`/api/public/bookings/${code}/cancel`)
      .send({ reason: "Acara keluarga" })
      .expect(200);

    const after = await prisma.booking.findUniqueOrThrow({
      where: { id: booking.id },
      include: { refunds: true, slots: true },
    });
    expect(after.status).toBe("cancelled");
    expect(after.slots).toHaveLength(0);
    expect(after.refunds).toHaveLength(1);
    expect(after.refunds[0]?.status).toBe("requested");
    expect(after.refunds[0]?.amount).toBe(100000);
  });

  it("does not refund a cancellation inside the 18-hour cutoff", async () => {
    const start = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000 + 2 * 3_600_000);
    const end = new Date(start.getTime() + 3_600_000);
    const customer = await prisma.customer.create({
      data: { id: newId(), name: "Late Cancel", phone: "6281110000022" },
    });
    const code = generateBookingCode();
    const booking = await prisma.booking.create({
      data: {
        id: newId(),
        code,
        venueId,
        courtId: courtA,
        customerId: customer.id,
        startAt: start,
        endAt: end,
        status: "confirmed",
        source: "online",
        totalPrice: 200000,
        depositAmount: 100000,
        paidAmount: 100000,
        idempotencyKey: `late-${newId()}`,
        slots: { create: { id: newId(), courtId: courtA, startAt: start } },
        payments: {
          create: {
            id: newId(),
            provider: "manual",
            amount: 100000,
            status: "paid",
            method: "cash",
            paidAt: new Date(),
          },
        },
      },
    });
    const result = await cancelBookingAsCustomer({ code, reason: "Mendadak" });
    expect(result.eligibility.eligible).toBe(false);
    const after = await prisma.booking.findUniqueOrThrow({
      where: { id: booking.id },
      include: { refunds: true },
    });
    expect(after.status).toBe("cancelled");
    expect(after.refunds).toHaveLength(0);
  });
});

describe("admin operations", () => {
  it("rejects staff on admin-only endpoints but allows the dashboard", async () => {
    await staffAgent.get("/api/admin/dashboard").expect(200);
    await staffAgent.get("/api/admin/reports/revenue").expect(403);
    await staffAgent.get("/api/admin/venue").expect(403);
    await adminAgent.get("/api/admin/reports/revenue").expect(200);
  });

  it("requires CSRF for admin mutations", async () => {
    const agent = request.agent(app);
    await agent
      .post("/api/admin/auth/login")
      .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD, remember: false })
      .expect(200);
    const response = await agent.post("/api/admin/bookings").send({});
    expect(response.status).toBe(403);
  });

  it("creates an unpaid manual booking and records a settlement", async () => {
    const startAt = venueDateTime(datePlus(6), "19:00", TZ).toISOString();
    const created = await adminAgent
      .post("/api/admin/bookings")
      .send({
        courtId: courtA,
        startAt,
        customer: { name: "Walk In", phone: "6281110000030" },
        source: "walk_in",
        payment: { mode: "unpaid", method: "cash" },
        sendWa: false,
        waConsent: false,
      })
      .expect(201);
    const bookingId = created.body.data.id;
    const detail = await adminAgent.get(`/api/admin/bookings/${bookingId}`).expect(200);
    expect(detail.body.data.status).toBe("confirmed");
    expect(detail.body.data.paidAmount).toBe(0);
    expect(detail.body.data.remainingAmount).toBeGreaterThan(0);

    await adminAgent
      .post(`/api/admin/bookings/${bookingId}/payments`)
      .send({
        type: "settlement",
        method: "cash",
        amount: detail.body.data.totalPrice,
        note: "Lunas di kasir",
      })
      .expect(201);
    const after = await adminAgent.get(`/api/admin/bookings/${bookingId}`).expect(200);
    expect(after.body.data.paidAmount).toBe(detail.body.data.totalPrice);
    expect(after.body.data.remainingAmount).toBe(0);
  });

  it("rejects a closure that overlaps an existing booking", async () => {
    const response = await adminAgent
      .post("/api/admin/closures")
      .send({
        courtId: courtA,
        date: datePlus(6),
        startTime: "18:30",
        endTime: "19:30",
        reason: "maintenance",
      });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("CLOSURE_CONFLICT");
  });

  it("enforces refund totals inside a transaction", async () => {
    const booking = await prisma.booking.findFirstOrThrow({
      where: { status: "confirmed", paidAmount: { gt: 0 } },
      include: { payments: true },
    });
    const payment = booking.payments.find((item) => item.status === "paid");
    expect(payment).toBeDefined();
    const response = await adminAgent
      .post(`/api/admin/payments/${payment!.id}/refunds`)
      .send({ amount: payment!.amount + 5000, reason: "Over refund" });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("REFUND_EXCEEDS_PAYMENT");
  });
});

describe("auth rate limiting", () => {
  it("blocks the sixth failed login within the window", async () => {
    resetRateLimits();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await request(app)
        .post("/api/admin/auth/login")
        .send({ email: STAFF_EMAIL, password: "wrong-password", remember: false });
      expect(response.status).toBe(401);
    }
    const blocked = await request(app)
      .post("/api/admin/auth/login")
      .send({ email: STAFF_EMAIL, password: "wrong-password", remember: false });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMITED");
  });
});
