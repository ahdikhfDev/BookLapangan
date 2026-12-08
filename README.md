<img src="assets/icon.svg" width="56" height="56" alt="Arenaku">

# Arenaku

**Main tanpa rebutan jadwal.** Satu aplikasi web untuk satu venue futsal: pelanggan melihat slot kosong, memesan per jam, membayar DP secara online, dan menerima konfirmasi lewat WhatsApp. Pengelola mengatur lapangan, harga, jadwal, pembayaran, dan laporan dari satu dashboard.

Aplikasi ini dibangun mengikuti dokumen perencanaan di [`docs/planning/`](docs/planning/README.md). Status saat ini: **MVP lengkap dan dapat dijalankan secara lokal dalam mode demo**; integrasi Midtrans dan WAHA sudah tersedia lewat adapter dan tinggal diisi kredensial untuk mode live.

![Landing page](docs/screenshots/landing.png)

## Yang sudah berjalan

**Publik**

- Landing venue: lapangan, harga mulai, jam operasional, dan slot hari ini.
- Pilih jadwal 14 hari ke depan dengan grid slot per lapangan (tersedia, terisi, diblokir, lewat).
- Booking tanpa registrasi: nama + HP, syarat, persetujuan WhatsApp terpisah.
- Hold slot 15 menit, idempotency key, dan pencegahan double booking lewat unique index `(courtId, startAt)`.
- Pembayaran DP Midtrans Snap (mode demo menyediakan simulasi pembayaran).
- Halaman status/e-tiket, cek booking dengan kode + 4 digit HP, pembatalan, dan permintaan reschedule.
- Halaman kebijakan dengan markdown aman (tanpa `dangerouslySetInnerHTML`).
- Mobile-first, target sentuh 44px, tanpa scroll horizontal di 360px.

**Admin / staff**

- Login email/password (Argon2id), session cookie HttpOnly, CSRF double-submit, rate limit.
- Dashboard hari ini: booking, pendapatan diterima, okupansi, hold aktif, antrean tindakan.
- Papan jadwal semua lapangan per hari, klik slot kosong untuk booking manual.
- Daftar & detail booking: konfirmasi, selesai, no-show, batal, catat pembayaran manual, kirim ulang WA.
- Booking manual walk-in/telepon/WhatsApp (unpaid, DP, atau lunas).
- Lapangan, aturan harga weekday/weekend/holiday, hari libur, blokir slot.
- Pembayaran, rekonsiliasi Midtrans, refund request/approve/reject/process.
- Pelanggan, riwayat booking, catatan, opt-out WhatsApp.
- Log notifikasi WA, retry, status sesi WAHA.
- Laporan pendapatan, piutang, metode pembayaran, okupansi, dan audit log.
- Pengaturan venue, DP, cutoff pembatalan, jam reminder, teks kebijakan, akun staff.

**Worker in-process** (tanpa Redis)

- Expire hold setiap menit dan melepas slot.
- Reminder H-1 dan H-2, dengan dedupe per booking/template.
- Retry WA 3× (backoff 1/5/15 menit), rate limit pengiriman, payload retention 90 hari.
- Rekonsiliasi pembayaran Midtrans setiap 10 menit.
- Pembersihan sesi kedaluwarsa.

## Screenshot

| Pilih jadwal | E-tiket / status |
|---|---|
| ![Jadwal](docs/screenshots/schedule.png) | ![Status](docs/screenshots/booking-status.png) |

| Dashboard admin | Papan jadwal |
|---|---|
| ![Dashboard](docs/screenshots/admin-dashboard.png) | ![Jadwal admin](docs/screenshots/admin-schedule.png) |

## Stack

| Area | Implementasi |
|---|---|
| Frontend | React 19, Vite 6, TypeScript, React Router 7, TanStack Query 5, Tailwind CSS 4, komponen shadcn-style + Radix primitives |
| Backend | Node.js 22+, Express 5, TypeScript, Zod, Pino |
| Database | SQLite (WAL) + Prisma 6; uang disimpan sebagai integer rupiah; waktu UTC, ditampilkan `Asia/Jakarta` |
| Auth | Argon2id (`@node-rs/argon2`), session DB, cookie HttpOnly, CSRF |
| Integrasi | Midtrans Snap + webhook SHA512; WAHA `sendText` + webhook ack/opt-out |
| Worker | `node-cron` setiap menit, tabel `NotificationJob` |
| Test | Vitest + Supertest (unit & integrasi) |

## Menjalankan secara lokal

Prasyarat: **Node.js 22+**, npm 10+, Git. Tidak perlu Docker/Redis/PostgreSQL.

```bash
# 1. Install dependency
npm install

# 2. Siapkan environment API
copy .env.example apps/api/.env        # Windows
# cp .env.example apps/api/.env         # macOS/Linux
# Ganti SESSION_SECRET dengan string acak minimal 32 karakter.

# 3. Generate Prisma client (jika postinstall npm diblokir)
npm run db:generate

# 4. Migrasi dan seed
npm run db:migrate
npm run db:seed

# 5. Jalankan web + API
npm run dev
```

- Web: <http://127.0.0.1:5173>
- API: <http://localhost:3000/api/health>
- Prisma Studio: `npm run db:studio`

Seed development membuat venue contoh, 2 lapangan, aturan harga, 5 booking demo relatif hari ini, dan akun:

| Role | Email | Password |
|---|---|---|
| Admin | `admin@arenaku.local` | `arenaku-admin-2026` |
| Staff | `staff@arenaku.local` | `arenaku-staff-2026` |

> Kredensial ini hanya untuk development. Seed production menolak password default. Ganti sebelum go-live.

### Mode demo Midtrans & WhatsApp

Secara default `.env` memakai `MIDTRANS_MOCK=true` dan `WAHA_MOCK=true`:

- Booking tetap membuat payment `pending`; halaman status menampilkan tombol **Simulasikan pembayaran** yang mengonfirmasi booking seperti webhook Midtrans.
- Pesan WhatsApp tidak dikirim ke nomor asli; isi pesan dan nomor tersamar dicatat di log API.
- Worker tetap berjalan dan memproses job seolah WAHA `WORKING`.

Untuk mode live:

1. Isi `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, set `MIDTRANS_MOCK=false`, dan daftarkan webhook `https://domain/api/webhooks/midtrans`.
2. Jalankan WAHA, isi `WAHA_BASE_URL`, `WAHA_API_KEY`, `WAHA_WEBHOOK_SECRET`, set `WAHA_MOCK=false`, lalu scan QR dari sesi WAHA.
3. Pastikan `APP_BASE_URL` adalah URL publik (dipakai untuk tautan status dan callback Snap).

## Perintah

```bash
npm run dev            # web :5173 + api :3000
npm run build          # build shared, api, web
npm run start          # jalankan API hasil build (menyajikan apps/web/dist jika ada)
npm run lint           # ESLint
npm run typecheck      # tsc semua workspace
npm test               # Vitest shared + API
npm run db:migrate     # prisma migrate dev
npm run db:deploy      # prisma migrate deploy (production)
npm run db:seed        # seed venue/admin
npm run backup         # VACUUM INTO + gzip ke BACKUP_DIR
npm run user:reset-password -- --email admin@example.com
npm run backup:restore -- backup/arenaku-....db.gz.enc restored.db
```

## Struktur repo

```text
apps/
  api/                 Express + Prisma + worker
    prisma/              schema, migrasi, seed
    src/
      routes/            public, admin, webhooks, internal
      services/          booking, pricing, availability, payment, notify, report
      integrations/      midtrans, waha
      jobs/              worker cron
      middleware/        auth, csrf, rate limit, error, request id
  web/                 React + Vite
    src/
      pages/public/      landing, jadwal, form, status, lookup, kebijakan
      pages/admin/       dashboard, jadwal, booking, pembayaran, laporan, dll.
      components/        UI, booking, admin, brand
      lib/               api client, auth, query keys
packages/shared/       enum, Zod schema, tipe DTO, uang, tanggal, template WA
docs/planning/         dokumen produk & engineering (source of truth)
docs/screenshots/      tangkapan layar verifikasi
deploy/                Caddy, systemd, logrotate, WAHA
scripts/backup.mjs
```

## Keputusan implementasi & penyimpangan kecil

Dokumen perencanaan tetap menjadi acuan. Beberapa penyesuaian teknis yang tidak mengubah perilaku produk:

1. **Enum SQLite.** SQLite tidak mendukung enum native Prisma. Nilai enum disimpan sebagai `TEXT` dan divalidasi oleh Zod + konstanta di `packages/shared`. Nilai string identik dengan `docs/planning/09`.
2. **`BEGIN IMMEDIATE`.** Prisma tidak mengekspos `BEGIN IMMEDIATE`; penulisan memakai interactive transaction + retry `SQLITE_BUSY` + unique constraint `BookingSlot(courtId,startAt)` sebagai pengaman terakhir. Ini tetap mencegah double booking (diuji dengan dua request paralel).
3. **Midtrans gagal saat booking dibuat.** Booking tetap dibuat dan API mengembalikan `201` dengan `payment.snapRedirectUrl = null`, bukan `503` tanpa data. UI menampilkan tombol coba lagi/WA. Ini menjaga pelanggan tidak kehilangan kode booking.
4. **Reminder H-1.** Worker mengirim pengingat setelah jam reminder venue (default 09:00) dan melakukan catch-up bila server sempat mati, bukan hanya tepat pada menit 09:00.
5. **Vite 6** dipakai sesuai dokumen; React 19, Express 5, Prisma 6, Tailwind 4.
6. **Foto lapangan** hanya URL eksternal; tidak ada upload file (sesuai batasan MVP).
7. **Mode demo** ditambahkan untuk Midtrans/WAHA agar seluruh alur dapat diuji tanpa kredensial.

## Testing

```bash
npm test
```

Saat ini:

- **19 unit test** shared: pembulatan DP, format uang, outstanding per status, normalisasi nomor HP, tanggal/timezone, template WhatsApp.
- **22 integration test** API: health, katalog, availability tanpa PII, booking + slot + payment, idempotency, double booking paralel, hold expiry, limit hold, webhook valid/idempoten/signature salah/amount mismatch, lookup, pembatalan refund vs hangus, role staff, CSRF, booking manual + pelunasan, blokir bentrok, refund melebihi nominal, dan rate limit login.
- Verifikasi browser manual (Playwright) pada desktop 1440px dan mobile 390×844: landing, jadwal, form, pembayaran simulasi, status, lookup, login admin, dashboard, papan jadwal, booking manual, detail booking, reschedule request + approval, pengaturan, pembayaran, notifikasi, laporan, audit. Tidak ada error console atau horizontal scroll.

Belum diotomasi: 12 skenario E2E penuh di `docs/planning/13-TESTING.md`, UAT Midtrans/WAHA asli, backup restore drill di VPS, dan load test.

## Deployment

File contoh ada di [`deploy/`](deploy/README.md): Caddy, systemd, logrotate, dan WAHA. Ringkasnya:

1. Build di CI/lokal: `npm ci && npm run build`.
2. Salin repo/build ke VPS, jalankan `npm ci --omit=dev`, `npx prisma migrate deploy`, lalu seed.
3. Simpan env production di `/etc/arenaku/arenaku.env` (permission 600).
4. Jalankan `systemd` unit, Caddy untuk HTTPS/static/API, dan WAHA di localhost.
5. Backup harian dengan `npm run backup` + retensi 30 hari; uji restore.

## Batasan MVP (sesuai brief)

Tidak ada Redis/message broker, PostgreSQL, multi-venue, aplikasi mobile/PWA offline, login pelanggan, auto-refund Midtrans, upload file, email transaksional, kalender eksternal, promo, atau dynamic pricing. Semua itu ditunda sampai ada kebutuhan nyata.

## Dokumen

- [Implementation status](docs/IMPLEMENTATION-STATUS.md)
- [Product & engineering brief](docs/planning/README.md)
- [Alur aplikasi](docs/planning/03-APPLICATION-FLOW.md)
- [Booking engine](docs/planning/04-BOOKING-ENGINE.md)
- [Pembayaran](docs/planning/05-PAYMENTS.md)
- [WhatsApp](docs/planning/06-WHATSAPP-NOTIFICATIONS.md)
- [Skema database](docs/planning/09-DATABASE-SCHEMA.md)
- [API reference](docs/planning/10-API-REFERENCE.md)
- [Acceptance criteria](docs/planning/16-ACCEPTANCE-CRITERIA.md)
