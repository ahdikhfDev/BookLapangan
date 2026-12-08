import { addDaysISO, computeDeposit, venueDateISO, venueDateTime } from "@arenaku/shared";
import { prisma } from "../src/lib/db.js";
import { env, isProduction } from "../src/env.js";
import { newId, generateBookingCode } from "../src/lib/ids.js";
import { assertSeedPasswordSafe, hashPassword } from "../src/services/auth.js";

const TERMS = `# Syarat & Ketentuan Booking

## Pembayaran
- Booking online dikonfirmasi setelah DP diterima melalui Midtrans.
- DP default 50% dari total, dibulatkan ke bawah ke kelipatan Rp1.000.
- Sisa pembayaran dibayar di venue (tunai atau QRIS statis).

## Pembatalan & Refund
- Pembatalan maksimal 18 jam sebelum jadwal: DP dikembalikan penuh secara manual oleh admin dalam 1–3 hari kerja.
- Pembatalan kurang dari 18 jam: DP hangus, kecuali venue membatalkan jadwal.
- Reschedule hanya satu kali per booking dan harus disetujui admin, maksimal 18 jam sebelum jadwal.

## Kehadiran
- Datang 10 menit lebih awal.
- Keterlambatan tidak menambah durasi bermain.
- Jika pelanggan tidak datang 15 menit setelah jam mulai, booking dapat ditandai no-show dan DP hangus.

## WhatsApp
- Konfirmasi dan pengingat dikirim lewat WhatsApp hanya jika kamu mencentang persetujuan.
- Balas STOP untuk berhenti menerima pesan. Status booking tetap bisa dilihat di website.`;

async function seed() {
  const existingVenue = await prisma.venue.findFirst();
  const venue =
    existingVenue ??
    (await prisma.venue.create({
      data: {
        id: newId(),
        name: "Arenaku",
        address: "Jl. Melati Raya No. 12, Jakarta Selatan",
        phone: "021-555-0199",
        timezone: env.VENUE_TIMEZONE,
        openTime: "08:00",
        closeTime: "23:00",
        slotMinutes: 60,
        depositPercent: 50,
        cancelCutoffHours: 18,
        reminderH1Time: "09:00",
        reminderH2Enabled: true,
        reminderExpiredEnabled: false,
        waSession: env.WAHA_SESSION,
        termsText: TERMS,
      },
    }));

  if (existingVenue && !existingVenue.termsText) {
    await prisma.venue.update({ where: { id: venue.id }, data: { termsText: TERMS } });
  }

  const courtCount = await prisma.court.count({ where: { venueId: venue.id } });
  if (courtCount === 0) {
    await prisma.court.createMany({
      data: [
        {
          id: newId(),
          venueId: venue.id,
          name: "Lapangan A",
          description: "Rumput sintetis, pencahayaan LED, tribun penonton.",
          basePricePerHour: 150_000,
          sortOrder: 1,
        },
        {
          id: newId(),
          venueId: venue.id,
          name: "Lapangan B",
          description: "Rumput sintetis, atap, cocok untuk sore dan malam.",
          basePricePerHour: 150_000,
          sortOrder: 2,
        },
      ],
    });
  }

  if ((await prisma.priceRule.count()) === 0) {
    await prisma.priceRule.createMany({
      data: [
        {
          id: newId(),
          courtId: null,
          dayType: "weekday",
          startTime: "08:00",
          endTime: "17:00",
          pricePerHour: 150_000,
        },
        {
          id: newId(),
          courtId: null,
          dayType: "weekday",
          startTime: "17:00",
          endTime: "23:00",
          pricePerHour: 200_000,
        },
        {
          id: newId(),
          courtId: null,
          dayType: "weekend",
          startTime: "08:00",
          endTime: "23:00",
          pricePerHour: 250_000,
        },
        {
          id: newId(),
          courtId: null,
          dayType: "holiday",
          startTime: "08:00",
          endTime: "23:00",
          pricePerHour: 275_000,
        },
      ],
    });
  }

  assertSeedPasswordSafe(env.SEED_ADMIN_PASSWORD);
  const admin = await prisma.user.findUnique({ where: { email: env.SEED_ADMIN_EMAIL } });
  if (!admin) {
    await prisma.user.create({
      data: {
        id: newId(),
        email: env.SEED_ADMIN_EMAIL,
        name: "Admin Arenaku",
        role: "admin",
        passwordHash: await hashPassword(env.SEED_ADMIN_PASSWORD),
      },
    });
    console.log(`Admin dibuat: ${env.SEED_ADMIN_EMAIL}`);
  }

  if (!isProduction) {
    const staff = await prisma.user.findUnique({ where: { email: env.SEED_STAFF_EMAIL } });
    if (!staff) {
      await prisma.user.create({
        data: {
          id: newId(),
          email: env.SEED_STAFF_EMAIL,
          name: "Staff Arena",
          role: "staff",
          passwordHash: await hashPassword(env.SEED_STAFF_PASSWORD),
        },
      });
      console.log(`Staff dibuat: ${env.SEED_STAFF_EMAIL}`);
    }
    await seedDemoBookings(venue);
  }

  console.log("Seed selesai.");
}

async function seedDemoBookings(venue: Awaited<ReturnType<typeof prisma.venue.findFirstOrThrow>>) {
  const courts = await prisma.court.findMany({ where: { venueId: venue.id }, orderBy: { sortOrder: "asc" } });
  if (courts.length === 0) return;
  const tz = venue.timezone;
  const today = venueDateISO(new Date(), tz);

  const samples = [
    {
      key: "seed-demo-1",
      customer: { name: "Budi Santoso", phone: "6281234567890", email: "budi@example.com" },
      court: 0,
      date: addDaysISO(today, 1),
      time: "19:00",
      status: "confirmed",
      consent: true,
      source: "online",
    },
    {
      key: "seed-demo-2",
      customer: { name: "Sari Dewi", phone: "6281298765432", email: null },
      court: 1,
      date: addDaysISO(today, 1),
      time: "20:00",
      status: "confirmed",
      consent: true,
      source: "walk_in",
    },
    {
      key: "seed-demo-3",
      customer: { name: "Rizky Pratama", phone: "6281355557777", email: null },
      court: 0,
      date: addDaysISO(today, 2),
      time: "17:00",
      status: "confirmed",
      consent: false,
      source: "phone",
    },
    {
      key: "seed-demo-4",
      customer: { name: "Dina Maulida", phone: "6281377771111", email: null },
      court: 1,
      date: addDaysISO(today, 2),
      time: "18:00",
      status: "pending_payment",
      consent: true,
      source: "online",
    },
    {
      key: "seed-demo-5",
      customer: { name: "Fajar Nugroho", phone: "6281388882222", email: null },
      court: 0,
      date: addDaysISO(today, -1),
      time: "19:00",
      status: "completed",
      consent: true,
      source: "walk_in",
    },
  ];

  const rules = await prisma.priceRule.findMany({ where: { deletedAt: null } });

  for (const sample of samples) {
    const exists = await prisma.booking.findUnique({ where: { idempotencyKey: sample.key } });
    if (exists) continue;
    const court = courts[sample.court] ?? courts[0];
    if (!court) continue;
    const startAt = venueDateTime(sample.date, sample.time, tz);
    const slotExists = await prisma.bookingSlot.findUnique({
      where: { courtId_startAt: { courtId: court.id, startAt } },
    });
    if (slotExists) continue;

    const day = new Date(`${sample.date}T12:00:00Z`).getUTCDay();
    const dayType = day === 0 || day === 6 ? "weekend" : "weekday";
    const minute = Number(sample.time.split(":")[0]) * 60 + Number(sample.time.split(":")[1]);
    const rule =
      rules.find(
        (item) =>
          item.dayType === dayType &&
          item.courtId === null &&
          minute >= Number(item.startTime.split(":")[0]) * 60 &&
          minute < Number(item.endTime.split(":")[0]) * 60,
      ) ?? null;
    const total = rule?.pricePerHour ?? court.basePricePerHour ?? 150_000;
    const deposit = computeDeposit(total, venue.depositPercent);
    const paid = sample.status === "pending_payment" ? 0 : deposit.deposit;
    const customer = await prisma.customer.upsert({
      where: { phone: sample.customer.phone },
      create: {
        id: newId(),
        name: sample.customer.name,
        phone: sample.customer.phone,
        email: sample.customer.email,
        waConsentAt: sample.consent ? new Date() : null,
      },
      update: {},
    });
    const code = generateBookingCode();
    const bookingId = newId();
    const booking = await prisma.booking.create({
      data: {
        id: bookingId,
        code,
        venueId: venue.id,
        courtId: court.id,
        customerId: customer.id,
        startAt,
        endAt: new Date(startAt.getTime() + venue.slotMinutes * 60 * 1000),
        status: sample.status,
        source: sample.source,
        totalPrice: total,
        depositAmount: deposit.deposit,
        paidAmount: paid,
        holdUntil:
          sample.status === "pending_payment" ? new Date(Date.now() + 15 * 60 * 1000) : null,
        confirmedAt: sample.status === "pending_payment" ? null : new Date(),
        completedAt: sample.status === "completed" ? new Date() : null,
        idempotencyKey: sample.key,
        slots: {
          create: { id: newId(), courtId: court.id, startAt },
        },
        ...(paid > 0
          ? {
              payments: {
                create: {
                  id: newId(),
                  provider: "manual",
                  amount: paid,
                  status: "paid",
                  method: sample.source === "online" ? "qris_static" : "cash",
                  paidAt: new Date(),
                },
              },
            }
          : sample.status === "pending_payment"
            ? {
                payments: {
                  create: {
                    id: newId(),
                    provider: "manual",
                    amount: deposit.deposit,
                    status: "pending",
                    method: "cash",
                    expiresAt: new Date(Date.now() + 15 * 60 * 1000),
                  },
                },
              }
            : {}),
      },
    });
    console.log(`Demo booking ${booking.code} (${sample.customer.name}) dibuat.`);
  }
}

seed()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
