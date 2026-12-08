# Arenaku — Product & Engineering Brief

**Status:** Planning baseline
**Product:** Arenaku (nama kerja, bisa diganti)
**Primary goal:** Satu aplikasi web untuk satu venue futsal dengan 2–4 lapangan, di mana pelanggan bisa melihat slot kosong, memesan per jam, membayar DP 50% secara online, dan menerima konfirmasi serta pengingat lewat WhatsApp; sementara pengelola mengatur lapangan, harga, jadwal, pembayaran, dan laporan dari satu dashboard admin.

## Source of truth and design constraints

Tidak ada mockup, brand guideline, atau repo yang dilampirkan user. Karena itu:

- Tidak ada brand fact yang diwarisi. Nama **Arenaku** adalah nama kerja yang dipilih planner dan boleh diganti sebelum implementasi.
- Arah visual ditetapkan di `02-UI-UX-SYSTEM.md` (navy + lime, Plus Jakarta Sans + Inter). Semua warna dan font di dokumen itu adalah keputusan, bukan referensi eksternal.
- Bahasa produk: Bahasa Indonesia. Zona waktu venue: `Asia/Jakarta` (WIB). Mata uang: IDR, disimpan sebagai integer rupiah tanpa desimal.
- Semua jam yang ditampilkan ke pengguna adalah waktu lokal venue, bukan UTC.

## Non-negotiable technical decisions

| Area | Decision |
|---|---|
| Frontend | React 19 + Vite + TypeScript, React Router 7, TanStack Query, Tailwind CSS 4 + shadcn/ui |
| Backend | Node.js 22 + Express 5 + TypeScript, Zod untuk validasi, Pino untuk log |
| Database | SQLite (WAL mode) + Prisma ORM. Satu file DB, satu instance aplikasi |
| Auth admin | Email + password (Argon2id), session cookie HttpOnly, role `admin` dan `staff` |
| Auth pelanggan | Tanpa password. Booking diakses lewat kode booking + 4 digit terakhir nomor HP |
| Pembayaran | Midtrans Snap; DP default 50% (dapat diubah admin 0–100%); pelunasan di venue |
| WhatsApp | WAHA self-hosted (satu session per venue), diakses lewat adapter HTTP |
| Job/queue | Tabel `NotificationJob` + worker in-process (`node-cron` tiap menit). Tidak ada Redis |
| Hosting | Satu VPS Linux, Caddy reverse proxy, systemd, backup harian SQLite |
| Bahasa kode | Identifier, enum, endpoint, nama tabel: English. Teks UI: Bahasa Indonesia |

**Do not add for MVP:**

- Redis, RabbitMQ, Kafka, atau message broker lain.
- Microservices, Kubernetes, atau multi-region deployment.
- PostgreSQL/MySQL (SQLite cukup untuk satu venue; migrasi ditunda sampai ada kebutuhan nyata).
- Aplikasi mobile native atau PWA offline-first.
- Multi-venue / multi-tenant SaaS, turnamen, liga, membership berjenjang.
- Login pelanggan dengan password, OAuth, atau media sosial.
- Kalender eksternal (Google Calendar), email transaksional, atau SMS.
- AI chat, rekomendasi, atau dynamic pricing berbasis AI.
- File upload di MVP: foto lapangan memakai URL eksternal.

## Assumptions

Diambil karena user tidak menentukan; user boleh mengoreksi sebelum implementasi.

1. **Nama & brand:** "Arenaku", tagline "Main tanpa rebutan jadwal." Warna dan font seperti `02`.
2. **Lokasi & skala:** satu venue, 2–4 lapangan, 1 admin (pemilik) + maksimal 3 staff, puluhan booking per hari, < 5.000 booking/bulan.
3. **Model harga:** harga per jam, dibedakan weekday/weekend dan jam reguler/prime time. Tidak ada harga per paket atau per turnamen.
4. **DP:** 50% dari total booking, dibulatkan ke bawah ke kelipatan Rp1.000. Sisa dibayar di venue (tunai/QRIS statis), dicatat admin.
5. **Hold slot:** 15 menit sejak booking dibuat. Jika DP belum dibayar, slot otomatis dilepas.
6. **Pembatalan pelanggan:** boleh minimal 18 jam sebelum jadwal (sekitar H-1), DP dikembalikan penuh secara manual oleh admin (bukan auto-refund Midtrans di MVP). Setelah itu DP hangus, kecuali venue membatalkan.
7. **Reschedule:** satu kali per booking, minimal H-1, tergantung slot kosong, disetujui admin.
8. **Reminder WhatsApp:** H-1 pukul 09:00 dan 2 jam sebelum main. Hanya dikirim jika pelanggan mencentang persetujuan WA.
9. **Pembayaran:** Midtrans Snap (mode sandbox saat development). Biaya layanan gateway ditanggung venue dan tidak dibebankan ke pelanggan.
10. **Operasional:** jam buka default 08:00–23:00, slot 60 menit, tanpa buffer antar-booking. Semua dapat diubah admin.
11. **Bahasa dokumen:** Bahasa Indonesia, istilah teknis Inggris.
12. **Lokasi folder:** `C:\Users\ahdik\OneDrive\Documents\Coding\arenaku-planning`.

## Open questions

Pertanyaan yang hanya user bisa jawab; rekomendasi disertakan. Tidak menghambat implementasi fase 0–3.

1. **Nama final dan domain.** Rekomendasi: pakai "Arenaku" sampai ada nama final; domain dibeli sebelum fase 6.
2. **Nomor WhatsApp venue.** Satu nomor khusus (disarankan) atau nomor pribadi pemilik? Rekomendasi: nomor terpisah agar riwayat chat tidak bercampur.
3. **Kebijakan refund DP.** Apakah DP benar-benar dikembalikan saat batal H-1, atau hangus semua? Rekomendasi: refund penuh sampai H-1 18:00 untuk menjaga kepercayaan pelanggan.
4. **Pajak/service charge.** Apakah harga sudah termasuk pajak? Rekomendasi: harga all-in, tanpa baris pajak terpisah di MVP.
5. **Midtrans vs Xendit.** User memilih Midtrans; konfirmasi akun bisnis Midtrans sudah ada atau perlu daftar. Rekomendasi: daftar sebelum fase 4.
6. **Zona waktu.** Diasumsikan WIB. Jika venue di WITA/WIT, ubah `VENUE_TIMEZONE`.

## How to use these documents

Baca berurutan. `16-ACCEPTANCE-CRITERIA.md` adalah daftar selesai. Jika ada konflik antar-dokumen: berhenti, catat konfliknya, dan selesaikan sebelum mengubah arah. Jangan menambah layanan yang dilarang di README tanpa persetujuan user.

## MVP definition

Pelanggan dapat:

1. Membuka halaman venue dan melihat lapangan, harga, dan jam operasional.
2. Memilih tanggal dan melihat slot kosong per lapangan dalam bentuk grid jam.
3. Mengisi nama + nomor HP, menyetujui syarat, dan membuat booking dengan hold 15 menit.
4. Membayar DP 50% lewat Midtrans Snap dan kembali ke halaman status booking.
5. Menerima konfirmasi booking dan pengingat H-1 / 2 jam sebelum main lewat WhatsApp.
6. Melihat status booking dengan kode booking + 4 digit nomor HP.
7. Mengajukan pembatalan atau reschedule sesuai kebijakan.

Admin dapat:

8. Mengatur lapangan, jam operasional, harga weekday/weekend/prime time, dan hari libur.
9. Melihat papan jadwal harian semua lapangan dan membuat booking manual.
10. Memblokir slot (maintenance/acara), menandai booking selesai atau no-show, dan memproses refund.
11. Melihat daftar pembayaran, status pengiriman WhatsApp, dan laporan pendapatan harian/bulanan.

**Fase lanjutan (ditunda, tidak masuk MVP):**

- Auto-refund via Midtrans API dan rekonsiliasi otomatis.
- Akun pelanggan dengan riwayat booking dan poin loyalitas.
- Multi-venue, turnamen, dan membership.
- Pembayaran penuh online, cicilan, atau QRIS dinamis di venue.
- Dashboard analitik okupansi per jam dan ekspor Excel.
