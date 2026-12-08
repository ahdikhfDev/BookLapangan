<img src="assets/icon.svg" width="64" height="64" alt="BookLapangan">

# BookLapangan

**Arenaku — “Main tanpa rebutan jadwal.”** Satu aplikasi web untuk satu venue futsal: pelanggan melihat slot kosong, memesan per jam, membayar DP secara online, dan menerima konfirmasi lewat WhatsApp. Pengelola mengatur lapangan, harga, jadwal, pembayaran, dan laporan dari satu dashboard.

> **Nama:** repo ini bernama **BookLapangan**; brand produk yang dipakai di aplikasi saat ini adalah **Arenaku**. Nama, logo, warna, dan teks bisa diganti tanpa mengubah alur bisnis. Panduan penggantian ada di [Mengganti identitas venue](#mengganti-identitas-venue).

Status: **MVP lengkap, berjalan lokal, siap diuji dengan mode demo**. Integrasi Midtrans dan WAHA sudah diimplementasikan lewat adapter; tinggal mengisi kredensial untuk mode live. Detail bukti dan hal yang belum diuji ada di [Implementation status](docs/IMPLEMENTATION-STATUS.md).

![Landing page BookLapangan](docs/screenshots/landing.png)

## Daftar isi

- [Kenapa aplikasi ini dibuat](#kenapa-aplikasi-ini-dibuat)
- [Fitur lengkap](#fitur-lengkap)
- [Screenshot UI](#screenshot-ui)
- [Alur pemakaian detail](#alur-pemakaian-detail)
- [Arti status booking, pembayaran, dan refund](#arti-status)
- [Menjalankan secara lokal](#menjalankan-secara-lokal)
- [Akun demo](#akun-demo)
- [Mode demo vs mode live](#mode-demo-vs-mode-live)
- [Mengganti identitas venue](#mengganti-identitas-venue)
- [Stack, arsitektur, dan struktur repo](#stack-dan-arsitektur)
- [Testing](#testing)
- [Deployment](#deployment)
- [Batasan MVP](#batasan-mvp)

## Kenapa aplikasi ini dibuat

Banyak venue futsal masih mengelola jadwal lewat chat WhatsApp, buku catatan, dan transfer manual. Akibatnya sering terjadi:

- dua pelanggan merasa memesan jam yang sama;
- DP belum masuk tetapi slot sudah dijanjikan;
- admin lupa mengirim pengingat;
- laporan kas tidak cocok dengan jadwal;
- pelanggan harus menelepon hanya untuk menanyakan slot kosong.

BookLapangan menyelesaikan masalah itu dengan satu alur:

```text
Lihat slot → pilih jam → isi nama & HP → booking dikunci 15 menit
→ bayar DP via Midtrans → booking confirmed → WA konfirmasi
→ datang main → admin mencatat pelunasan → laporan & audit rapi
```

Aplikasi ini cocok untuk:

- pemilik satu venue futsal dengan 2–4 lapangan;
- pengelola yang ingin mulai online tanpa biaya langganan SaaS;
- developer yang ingin memakai, memodifikasi, atau menjual ulang aplikasi;
- tim kecil (1 admin + maksimal 3 staff) yang butuh dashboard operasional.

## Fitur lengkap

### Untuk pelanggan

| Fitur | Perilaku detail |
|---|---|
| Landing venue | Nama venue, alamat, telepon, jam operasional, kartu lapangan, harga mulai, dan preview slot terdekat. Jika hari ini penuh, preview otomatis menampilkan slot besok. |
| Pilih jadwal | Date strip 14 hari ke depan. Grid jam per lapangan dengan status **Tersedia / Terisi / Diblokir / Lewat**. Slot yang lewat atau terisi tidak bisa diklik. |
| Filter lapangan | Bisa melihat semua lapangan atau satu lapangan saja. Harga setiap slot dihitung dari aturan weekday/weekend/holiday dan prime time. |
| Booking tanpa akun | Cukup nama, nomor HP, email opsional, centang syarat, dan persetujuan WhatsApp (opsional, default mati). Tidak ada registrasi atau password pelanggan. |
| Hold 15 menit | Setelah form dikirim, slot langsung dikunci 15 menit. Jika DP belum dibayar sampai countdown habis, worker melepas slot otomatis. |
| Cegah double booking | Transaksi database + unique index `(courtId, startAt)`. Dua orang yang menekan slot sama pada saat yang sama: satu sukses, satu mendapat pesan “slot baru saja diambil”. |
| Pembayaran DP | DP default 50% (bisa 0–100% dari admin), dibulatkan ke bawah ke kelipatan Rp1.000. Pembayaran memakai Midtrans Snap: QRIS, VA, e-wallet, atau kartu sesuai yang diaktifkan di akun Midtrans. |
| E-tiket / status | Halaman `booking/:code` menampilkan kode 8 karakter, status, lapangan, jadwal, total, DP, sisa, riwayat pembayaran, refund, dan tombol batal/reschedule. |
| Cek booking | Input kode booking + 4 digit terakhir nomor HP. Kode saja tidak cukup; akses disimpan di cookie bertanda tangan 24 jam. |
| Pembatalan | Minimal 18 jam sebelum jadwal: DP bisa direfund (diproses manual admin). Kurang dari 18 jam: booking bisa dibatalkan tetapi DP hangus, kecuali venue membatalkan. |
| Reschedule | Satu kali per booking, hanya untuk booking confirmed, minimal 18 jam sebelum jadwal, dan harus disetujui admin. Slot baru dicek ulang saat approval. |
| Kebijakan | Halaman syarat & kebijakan yang bisa diedit admin, dirender dari markdown sederhana tanpa `dangerouslySetInnerHTML`. |
| Mobile-first | Layout diuji pada 360px, 390px, dan 1440px. Tidak ada horizontal scroll; target sentuh minimal 44px. |

### Untuk admin

| Menu | Kemampuan |
|---|---|
| Login | Email + password Argon2id, session cookie HttpOnly, CSRF double-submit, rate limit 5 percobaan/15 menit, idle timeout 8 jam. |
| Hari Ini | Booking hari ini vs kemarin, pendapatan diterima, persentase slot terisi, hold aktif, jadwal berikutnya, antrean refund/notifikasi/payment review, okupansi per lapangan, checklist tutup hari, dan aksi cepat. |
| Papan Jadwal | Timeline semua lapangan untuk satu tanggal. Klik slot kosong → booking manual. Klik booking → detail. Slot blokir dan no-show terlihat dengan warna + teks. |
| Daftar Booking | Filter tanggal/status/lapangan, pencarian kode/nama/4 digit HP, pagination, tombol booking manual. |
| Detail Booking | Data pelanggan, jadwal, ringkasan uang, pembayaran, refund, riwayat notifikasi WA, permintaan reschedule, dan audit log. Aksi: konfirmasi, selesai, no-show, batal, catat pembayaran, refund, kirim ulang WA. |
| Booking Manual | Untuk walk-in, telepon, atau WhatsApp. Pilihan pembayaran: belum bayar, DP diterima, atau lunas. Admin bisa override harga dengan alasan wajib dan audit log. |
| Lapangan & Harga | CRUD lapangan, foto via URL https, harga dasar, status aktif, urutan tampil. Aturan harga per lapangan/semua lapangan, weekday/weekend/holiday, rentang jam, validasi overlap. Hari libur. |
| Blokir Slot | Tutup satu/semua lapangan pada tanggal dan jam tertentu untuk maintenance, event, atau privat. Blokir yang bentrok dengan booking aktif ditolak beserta daftar bentrok. |
| Pembayaran | Daftar payment, filter status, pencarian, detail order/transaction ID, raw payload Midtrans (admin), event webhook, rekonsiliasi manual, dan antrean refund. |
| Refund | Request → approve/reject → process. Total refund tidak bisa melebihi nominal payment. Refund penuh mengubah status payment menjadi `refunded`; sebagian `partially_refunded`. |
| Pelanggan | Daftar pelanggan, nomor tersamar untuk staff, riwayat booking, catatan internal, dan opt-out WhatsApp manual. |
| Notifikasi | Log job WA, status queued/sending/sent/failed/skipped, error, retry manual, dan status sesi WAHA + tombol QR. |
| Laporan | Pendapatan diterima, refund, pendapatan bersih, piutang, nilai booking, jumlah booking per sumber, metode pembayaran, okupansi, dan rincian harian. Bisa dicetak lewat browser. |
| Pengaturan | Nama venue, alamat, telepon, jam buka/tutup, durasi slot 30/60 menit, DP %, cutoff pembatalan, jam reminder, toggle reminder, teks syarat, akun staff/admin, status WhatsApp. |
| Audit Log | Semua aksi yang mengubah uang/jadwal/harga/pengaturan/user, dengan pelaku, waktu, IP, nilai sebelum/sesudah. Read-only. |
| Peran staff | Staff hanya melihat Hari Ini, Papan Jadwal, Booking, dan Pelanggan. Refund, harga, laporan, pengaturan, audit, dan notifikasi hanya admin. Pembatasan ditegakkan di API, bukan hanya menu. |

### Otomatis di belakang layar

Worker berjalan di proses API setiap menit, tanpa Redis:

- Melepas slot booking `pending_payment` yang `holdUntil`-nya lewat.
- Menandai payment pending menjadi expired saat hold habis.
- Mengirim konfirmasi setelah pembayaran valid.
- Reminder H-1 pukul 09.00 (dengan catch-up bila server sempat mati).
- Reminder 2 jam sebelum main.
- Retry WA 3× dengan backoff 1/5/15 menit.
- Rekonsiliasi status Midtrans untuk payment pending setiap 10 menit.
- Menghapus payload notifikasi setelah 90 hari dan sesi kedaluwarsa.

### Keamanan dan integritas data

- Harga dan DP selalu dihitung ulang di server; nominal dari browser diabaikan.
- Webhook Midtrans diverifikasi signature SHA512 + `timingSafeEqual` + kecocokan nominal.
- Idempotency key mencegah booking ganda saat tombol diklik dua kali.
- Webhook idempoten lewat `PaymentEvent.providerEventId` unik.
- Refund divalidasi di dalam transaksi agar tidak melebihi nominal payment.
- Akses booking butuh kode + 4 digit HP, bukan hanya kode.
- Session admin disimpan sebagai hash di database; logout menghapus session di server.
- Semua waktu disimpan UTC dan ditampilkan `Asia/Jakarta`.
- Uang disimpan sebagai integer rupiah, bukan float.
- Audit log untuk aksi sensitif.

## Screenshot UI

Semua screenshot memakai data demo. Gambar tersimpan di [`docs/screenshots/`](docs/screenshots).

| Landing | Pilih jadwal |
|---|---|
| ![Landing](docs/screenshots/landing.png) | ![Jadwal](docs/screenshots/schedule.png) |

| Form booking | E-tiket / status |
|---|---|
| ![Form booking](docs/screenshots/booking-form.png) | ![Status booking](docs/screenshots/booking-status.png) |

| Dashboard admin | Papan jadwal |
|---|---|
| ![Dashboard](docs/screenshots/admin-dashboard.png) | ![Papan jadwal](docs/screenshots/admin-schedule.png) |

| Detail booking | Booking manual |
|---|---|
| ![Detail booking](docs/screenshots/admin-booking-detail.png) | ![Booking manual](docs/screenshots/admin-manual-booking.png) |

| Pembayaran | Refund |
|---|---|
| ![Pembayaran](docs/screenshots/admin-payments.png) | ![Refund](docs/screenshots/admin-refunds.png) |

| Lapangan & harga | Notifikasi WhatsApp |
|---|---|
| ![Lapangan](docs/screenshots/admin-courts.png) | ![Notifikasi](docs/screenshots/admin-notifications.png) |

| Laporan | Pengaturan |
|---|---|
| ![Laporan](docs/screenshots/admin-reports.png) | ![Pengaturan](docs/screenshots/admin-settings.png) |

| Pelanggan | Audit log |
|---|---|
| ![Pelanggan](docs/screenshots/admin-customers.png) | ![Audit](docs/screenshots/admin-audit.png) |

| Reschedule publik |
|---|
| ![Reschedule](docs/screenshots/public-reschedule.png) |

## Alur pemakaian detail

### 1. Pelanggan memesan slot

1. Buka landing, klik **Pesan Sekarang** atau **Lihat jadwal**.
2. Pilih tanggal di date strip 14 hari. Hari ini terpilih otomatis.
3. Pilih lapangan (atau “Semua”), lalu klik jam yang berstatus **Tersedia**.
4. Periksa ringkasan: lapangan, tanggal, jam, harga, DP, dan sisa di venue.
5. Isi nama, nomor HP, email opsional.
6. Centang persetujuan syarat. Centang persetujuan WhatsApp **hanya jika pelanggan setuju**.
7. Klik **Lanjut ke Pembayaran**. Server membuat booking + slot + payment dalam satu transaksi, lalu menahan slot 15 menit.
8. Pelanggan melihat e-tiket dan tombol **Bayar DP**.
9. Setelah DP diterima (webhook Midtrans atau simulasi demo), booking menjadi **Terkonfirmasi**.
10. Jika consent WA aktif, worker mengirim konfirmasi; H-1 dan 2 jam sebelum main pelanggan mendapat reminder.
11. Di venue, pelanggan menunjukkan e-tiket. Staff mencatat sisa pembayaran dan menandai **Selesai**.

### 2. Admin menjalankan hari operasional

1. Login di `/admin/login`.
2. Buka **Hari Ini** untuk melihat booking, uang masuk, hold aktif, dan hal yang perlu ditindaklanjuti.
3. Buka **Papan Jadwal** untuk melihat semua lapangan per jam. Klik slot kosong untuk booking walk-in, atau klik booking untuk detail.
4. Untuk booking baru dari telepon/WA: klik **Booking Manual**, pilih lapangan/jam, isi nama + HP, pilih sumber, dan pilih status pembayaran.
5. Saat pelanggan datang: buka detail booking → **Catat pembayaran** untuk pelunasan, lalu **Tandai selesai**.
6. Jika pelanggan tidak datang 15 menit setelah jam mulai: **Tandai no-show** (DP hangus).
7. Jika ada permintaan batal/reschedule, buka detail booking. Reschedule harus disetujui admin; sistem mengecek ulang slot baru.
8. Buka **Pembayaran → Refund** untuk approve/reject/process refund. Transfer dilakukan manual, lalu masukkan nomor referensi.
9. Buka **Notifikasi** jika ada WA gagal; klik **Kirim ulang**.
10. Buka **Laporan** untuk mencocokkan pendapatan, piutang, metode pembayaran, dan okupansi.
11. Setelah pukul 22.00, gunakan checklist **Tutup hari** di dashboard.

### 3. Staff shift

1. Login dengan akun staff masing-masing (jangan akun bersama).
2. Staff melihat Hari Ini, Papan Jadwal, Booking, dan Pelanggan saja.
3. Staff bisa membuat booking manual, mencatat DP/pelunasan, menandai selesai/no-show, dan membatalkan booking.
4. Staff tidak bisa memproses refund, mengubah harga, memblokir slot, melihat laporan, pengaturan, atau audit log.
5. Nomor HP lengkap hanya ditampilkan untuk booking hari ini; di luar itu nomor tersamar.

### 4. Contoh uji demo 5 menit

1. Buka landing → pilih slot besok → isi nama/HP → lanjut.
2. Di halaman status, klik **Simulasikan pembayaran** (mode demo).
3. Booking berubah menjadi **Terkonfirmasi** dan WA konfirmasi tercatat di log API.
4. Login admin → lihat booking tersebut di **Hari Ini** dan **Papan Jadwal**.
5. Buka detail booking → **Catat pembayaran** untuk melunasi sisa.
6. Buka **Notifikasi** untuk melihat job WA; buka **Laporan** untuk melihat uang masuk.
7. Coba **Booking Manual** dan **Blokir Slot**.
8. Coba login staff untuk memastikan menu admin tersembunyi dan `/admin/laporan` dialihkan.

## Arti status

### Booking

| Status | Arti | Slot |
|---|---|---|
| `pending_payment` | Booking online dibuat, menunggu DP, hold 15 menit | Dikunci |
| `confirmed` | DP diterima atau booking manual dikonfirmasi | Dikunci |
| `completed` | Pelanggan sudah main / check-out | Tetap terpakai |
| `cancelled` | Dibatalkan pelanggan/admin | Dilepas |
| `expired` | Hold habis sebelum DP dibayar | Dilepas |
| `no_show` | Pelanggan tidak datang | Tetap terpakai |

### Payment

| Status | Arti |
|---|---|
| `pending` | Menunggu pembayaran Midtrans/manual |
| `paid` | Pembayaran diterima |
| `failed` | Ditolak/gagal |
| `expired` | Transaksi/hold kedaluwarsa |
| `refunded` | Refund penuh sudah diproses |
| `partially_refunded` | Refund sebagian sudah diproses |

### Refund

`requested` → `approved` → `processed`, atau `requested` → `rejected`.

## Menjalankan secara lokal

Prasyarat: **Node.js 22+**, npm 10+, Git. Tidak perlu Docker, Redis, atau PostgreSQL.

```bash
# 1. Install dependency
npm install

# 2. Siapkan environment API
copy .env.example apps/api/.env        # Windows
# cp .env.example apps/api/.env         # macOS/Linux
# Ganti SESSION_SECRET dengan string acak minimal 32 karakter.

# 3. Generate Prisma client (jika postinstall npm diblokir)
npm run db:generate

# 4. Migrasi + seed data demo
npm run db:migrate
npm run db:seed

# 5. Jalankan web + API
npm run dev
```

- Web: <http://127.0.0.1:5173>
- API: <http://localhost:3000/api/health>
- Prisma Studio: `npm run db:studio`

Jika port bentrok atau ingin memulai ulang data:

```bash
npm run db:reset
npm run db:seed
```

## Akun demo

Seed development membuat venue contoh, 2 lapangan, aturan harga, 5 booking relatif hari ini, dan akun:

| Role | Email | Password |
|---|---|---|
| Admin | `admin@arenaku.local` | `arenaku-admin-2026` |
| Staff | `staff@arenaku.local` | `arenaku-staff-2026` |

> Kredensial hanya untuk development. Seed production menolak password default. Ganti sebelum go-live. Halaman login hanya menampilkan hint akun demo saat `import.meta.env.DEV` aktif.

## Mode demo vs mode live

### Mode demo (default)

`.env` memakai `MIDTRANS_MOCK=true` dan `WAHA_MOCK=true`.

- Booking tetap membuat payment pending.
- Halaman status menampilkan tombol **Simulasikan pembayaran** yang mengonfirmasi booking seperti webhook settlement.
- Pesan WhatsApp tidak dikirim ke nomor asli; teks dan nomor tersamar dicatat di log API.
- Worker tetap memproses job seolah WAHA `WORKING`.
- Cocok untuk demo ke calon pengguna, QA internal, atau pengembangan UI.

### Mode live

1. Isi `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, set `MIDTRANS_MOCK=false`, `MIDTRANS_IS_PRODUCTION=true/false`.
2. Daftarkan webhook `https://domain-anda/api/webhooks/midtrans` di dashboard Midtrans.
3. Jalankan WAHA, isi `WAHA_BASE_URL`, `WAHA_API_KEY`, `WAHA_WEBHOOK_SECRET`, `WAHA_SESSION`, set `WAHA_MOCK=false`.
4. Scan QR dari **Pengaturan → WhatsApp → Tampilkan QR**.
5. Pastikan `APP_BASE_URL` adalah URL publik HTTPS (dipakai tautan status dan callback Snap).
6. Lakukan UAT sandbox sebelum production.

Panduan deploy lengkap ada di [`deploy/README.md`](deploy/README.md).

## Mengganti identitas venue

Tidak perlu mengubah kode untuk data dasar:

1. Login admin → **Pengaturan → Venue**.
2. Ganti nama venue, alamat, telepon, jam buka/tutup, durasi slot, DP %, cutoff pembatalan, jam reminder, dan teks syarat.
3. Buka **Lapangan & Harga** untuk mengganti nama lapangan, deskripsi, foto URL, harga dasar, dan aturan harga.
4. Buka **Hari Libur** untuk menambah tanggal libur.
5. Buka **Pengguna** untuk membuat akun admin/staff.
6. Ganti logo/warna di `apps/web/public/favicon.svg`, `assets/icon.svg`, dan token warna di `apps/web/src/styles/globals.css` jika ingin rebranding total.
7. Ganti nama produk di teks UI dengan mencari `Arenaku` di `apps/web/src` dan template WA di `packages/shared/src/wa-templates.ts`.
8. Ganti `SEED_*` di `.env` untuk akun awal.

## Stack dan arsitektur

| Area | Implementasi |
|---|---|
| Frontend | React 19, Vite 6, TypeScript, React Router 7, TanStack Query 5, Tailwind CSS 4, komponen shadcn-style + Radix primitives |
| Backend | Node.js 22+, Express 5, TypeScript, Zod, Pino |
| Database | SQLite WAL + Prisma 6; uang integer rupiah; waktu UTC ditampilkan `Asia/Jakarta` |
| Auth | Argon2id (`@node-rs/argon2`), session database, cookie HttpOnly, CSRF |
| Integrasi | Midtrans Snap + webhook SHA512; WAHA `sendText` + webhook ack/opt-out |
| Worker | `node-cron` tiap menit, tabel `NotificationJob`, tanpa Redis |
| Test | Vitest + Supertest (unit & integrasi) |
| Deploy | Satu VPS, Caddy, systemd, SQLite backup |

```mermaid
flowchart LR
    P[Public SPA] --> API[Express API]
    A[Admin SPA] --> API
    API --> DB[(SQLite + Prisma)]
    API --> MT[Midtrans Snap]
    MT -->|webhook| API
    W[Worker node-cron] --> DB
    W --> WA[WAHA]
    WA -->|ack/STOP| API
```

Prinsip utama:

- **Slot adalah kebenaran.** Slot dikunci physical row `BookingSlot(courtId,startAt)`.
- **Bayar dulu, main kemudian.** Booking online baru sah setelah DP.
- **Satu proses, satu file DB.** Tidak ada Redis/message broker.
- **Integrasi tidak boleh membatalkan booking.** Midtrans/WAHA mati ≠ booking batal.
- **Uang harus bisa ditelusuri.** Payment, refund, dan audit terpisah.

### Struktur repo

```text
apps/
  api/                 Express + Prisma + worker
    prisma/            schema, migrasi, seed
    src/
      routes/          public, admin, webhooks, internal
      services/        booking, pricing, availability, payments, notify, report
      integrations/    midtrans, waha
      jobs/            worker cron
      middleware/      auth, csrf, rate limit, error, request id
  web/                 React + Vite
    src/
      pages/public/    landing, jadwal, form, status, lookup, kebijakan, reschedule
      pages/admin/     dashboard, jadwal, booking, pembayaran, laporan, dll.
      components/      UI, booking, admin, brand
      lib/             api client, auth, query keys
packages/shared/       enum, Zod schema, tipe DTO, uang, tanggal, template WA
docs/planning/         dokumen produk & engineering (source of truth)
docs/screenshots/      tangkapan layar
deploy/                Caddy, systemd, logrotate, WAHA
scripts/               backup, restore, reset password
```

## Perintah

```bash
npm run dev            # web :5173 + api :3000
npm run build          # build shared, api, web
npm run start          # jalankan API hasil build (menyajikan web/dist jika ada)
npm run lint           # ESLint
npm run typecheck      # TypeScript semua workspace
npm test               # Vitest shared + API
npm run db:generate    # generate Prisma client
npm run db:migrate     # prisma migrate dev
npm run db:deploy      # prisma migrate deploy (production)
npm run db:seed        # seed venue/admin/demo
npm run db:reset       # reset database development
npm run db:studio      # Prisma Studio
npm run backup         # VACUUM INTO + gzip + optional AES-256-GCM
npm run backup:restore -- <file> [output.db]
npm run user:reset-password -- --email admin@example.com
```

## Testing

```bash
npm test
```

Saat ini:

- **19 unit test** shared: pembulatan DP, format uang, outstanding per status, normalisasi nomor HP, tanggal/timezone, template WhatsApp.
- **22 integration test** API: health, katalog, availability tanpa PII, booking + slot + payment, idempotency, double booking paralel, hold expiry, limit hold, webhook valid/idempoten/signature salah/amount mismatch, lookup, pembatalan refund vs hangus, role staff, CSRF, booking manual + pelunasan, blokir bentrok, refund melebihi nominal, rate limit login.
- Verifikasi browser manual (Playwright) desktop 1440px dan mobile 390×844/360×800: landing, jadwal, form, pembayaran simulasi, status, lookup, login admin, dashboard, papan jadwal, booking manual, detail booking, reschedule request + approval, refund approve/process, pengaturan, pembayaran, notifikasi, laporan, audit. Tidak ada error console atau horizontal scroll.

Quality gate yang sudah lulus:

```text
npm run lint       ✅
npm run typecheck  ✅
npm test           ✅ 41 test
npm run build      ✅
```

Belum diotomasi: 12 skenario E2E penuh di `docs/planning/13-TESTING.md`, UAT Midtrans/WAHA asli, load test, dan restore drill di VPS.

## Deployment

File contoh ada di [`deploy/`](deploy/README.md): Caddy, systemd, logrotate, WAHA, env production, dan checklist go-live.

Ringkas:

1. Build: `npm ci && npm run build`.
2. Salin ke `/opt/arenaku`, jalankan `npm ci --omit=dev`.
3. Isi env di `/etc/arenaku/arenaku.env` (permission 600).
4. Jalankan migrasi + seed dengan env production.
5. Aktifkan systemd `arenaku`, Caddy HTTPS, dan WAHA di localhost.
6. Backup harian: `npm run backup`; isi `BACKUP_ENCRYPTION_KEY` agar terenkripsi.
7. Uji restore dengan `npm run backup:restore -- <file> /tmp/restored.db`.

## Batasan MVP

Sesuai brief, hal berikut sengaja belum ada:

- Redis, RabbitMQ, Kafka, atau message broker.
- PostgreSQL/MySQL, microservices, Kubernetes, multi-region.
- Multi-venue / multi-tenant SaaS.
- Aplikasi mobile native atau PWA offline-first.
- Login pelanggan, OAuth, membership, poin loyalitas.
- Auto-refund via Midtrans API (refund manual).
- Upload file (foto lapangan hanya URL https).
- Email transaksional, SMS, Google Calendar.
- Promo, kupon, dynamic pricing, AI chat.
- Ekspor Excel/CSV (tombol cetak browser tersedia).

## Dokumen

- [Implementation status & risiko](docs/IMPLEMENTATION-STATUS.md)
- [Product & engineering brief](docs/planning/README.md)
- [Alur aplikasi](docs/planning/03-APPLICATION-FLOW.md)
- [Booking engine](docs/planning/04-BOOKING-ENGINE.md)
- [Pembayaran](docs/planning/05-PAYMENTS.md)
- [WhatsApp](docs/planning/06-WHATSAPP-NOTIFICATIONS.md)
- [Skema database](docs/planning/09-DATABASE-SCHEMA.md)
- [API reference](docs/planning/10-API-REFERENCE.md)
- [Acceptance criteria](docs/planning/16-ACCEPTANCE-CRITERIA.md)
