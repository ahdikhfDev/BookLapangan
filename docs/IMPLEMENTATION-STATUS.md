# Implementation status

Terakhir diperbarui: 8 Desember 2026.

## Selesai & terverifikasi

| Area | Bukti |
|---|---|
| Landing, jadwal, form, pembayaran demo, status, lookup, kebijakan | Playwright manual di 1440×1000, 390×844, 360×800; tanpa error console |
| Booking + hold + double-booking + idempotency | 22 integration test API (termasuk dua request paralel) |
| Webhook Midtrans valid / duplikat / signature salah / nominal beda | Integration test |
| Expiry hold, limit hold, refund vs hangus | Integration test |
| Booking manual + pelunasan + closure conflict | Integration test + UI Playwright |
| Auth admin/staff, CSRF, rate limit login, role restriction | Integration test + UI Playwright |
| Dashboard, papan jadwal, booking detail, pembayaran/refund, pelanggan, notifikasi, laporan, pengaturan, audit | Playwright manual desktop + mobile |
| Worker reminder & konfirmasi WA (mock) | Log worker; job `sent` di halaman notifikasi |
| Build production + static SPA + API | `npm run build`, `npm run start`, smoke test HTTP |
| Backup/restore terenkripsi | `npm run backup` + `npm run backup:restore` diuji lokal |
| Quality gates | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` hijau |

## Belum diverifikasi (butuh kredensial/lingkungan nyata)

- **Midtrans sandbox/live**: pembuatan Snap nyata, QRIS/VA, webhook dari dashboard Midtrans, dan rekonsiliasi API. Mode demo mensimulasikan status paid.
- **WAHA live**: scan QR nomor venue, pengiriman nyata, ack, inbound STOP. Mode demo hanya mencatat ke log.
- **Deployment VPS**: Caddy, systemd, HTTPS, firewall, WAHA container, domain.
- **Backup restore drill di VPS**: script sudah diuji lokal, tetapi restore ke server produksi belum.
- **E2E Playwright 12 skenario** dari `docs/planning/13-TESTING.md` belum dijadikan suite otomatis; alur utama sudah diuji manual.
- **Load test** dan Lighthouse formal belum dijalankan.

## Penyimpangan teknis yang disengaja

1. SQLite tidak mendukung enum Prisma native → string divalidasi Zod (`packages/shared`).
2. Prisma tidak mengekspos `BEGIN IMMEDIATE` → interactive transaction + retry + unique constraint; double booking tetap diuji.
3. Midtrans gagal saat membuat booking → booking tetap `201` tanpa URL pembayaran, bukan `503` tanpa data.
4. Reminder H-1 memakai catch-up setelah jam reminder, bukan hanya tepat 09:00.
5. Mode demo Midtrans/WAHA ditambahkan agar alur bisa dijalankan tanpa kredensial.

## Risiko yang diketahui

- Refund manual/over-refund sangat bergantung pada transaksi SQLite; pengujian konkurensi refund belum diotomasi.
- QR WAHA dapat berubah bentuk response antar versi; endpoint proxy perlu diverifikasi saat integrasi live.
- Bundle awal ±190 KB gzip; admin dipecah per route, tetapi vendor utama belum di-split manual.
- Semua jam mengikuti `Asia/Jakarta`; venue di WITA/WIT memerlukan penggantian timezone di seed/DB dan verifikasi ulang.
