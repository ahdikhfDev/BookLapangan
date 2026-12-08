# 15 — Implementation Roadmap

**Build in small phases. Keep the app runnable at the end of every phase.** Setiap fase punya Definition of Done yang bisa diuji, bukan "sudah kelihatan jalan".

Estimasi di bawah untuk satu developer yang berpengalaman dengan stack ini; bukan janji. Perkiraan total 24–32 hari kerja.

## Phase 0 — Repository safety

Tujuan: tidak kehilangan pekerjaan dan punya titik kembali.

- [ ] Periksa folder tujuan; jika sudah ada kode, baca dan dokumentasikan sebelum mengubah.
- [ ] `git init`, `.gitignore` (node_modules, dist, .env, *.db, backup), commit awal.
- [ ] Buat `.env.example` dengan semua variabel dari `14`, tanpa nilai rahasia.
- [ ] Buat branch `main` + `develop`; tag `baseline` setelah commit pertama.
- [ ] Siapkan README repo singkat yang menunjuk ke folder planning ini.
- [ ] Pastikan tidak ada secret atau data pelanggan di repo.

**Definition of done:** repo bersih, `.env.example` lengkap, baseline ter-tag, dan `git status` bersih.

## Phase 1 — Foundation

Tujuan: kerangka yang bisa dijalankan end-to-end dengan satu halaman dan health check.

- [ ] Setup npm workspaces `apps/web`, `apps/api`, `packages/shared`.
- [ ] Vite + React + TypeScript + Tailwind + shadcn/ui; token warna dan font dari `02`.
- [ ] Express + Pino + Zod + error middleware + `requestId`.
- [ ] Prisma schema lengkap dari `09`; migrasi pertama; SQLite WAL + busy_timeout.
- [ ] Seed venue, 2 court, price rules, admin dari env.
- [ ] Auth admin: login, logout, `me`, session cookie, CSRF, rate limit.
- [ ] Layout publik + admin shell; route placeholder; halaman 404/500.
- [ ] `GET /api/health`; skrip `dev`, `build`, `lint`, `typecheck`, `test`.

**DoD:** `npm run dev` membuka landing kosong dan login admin berhasil; health hijau; `npm test` (1 smoke test) hijau; build sukses.

## Phase 2 — Courts, pricing, availability

Tujuan: admin bisa mengatur venue; publik bisa melihat slot yang benar (belum memesan).

- [ ] CRUD court + aktif/nonaktif + urutan.
- [ ] CRUD price rule + validasi tumpang tindih + fallback base price.
- [ ] Hari libur + closure (blokir slot), termasuk validasi bentrok booking (belum ada booking).
- [ ] Service availability dari `04` + endpoint `GET /api/public/availability`.
- [ ] Landing: kartu court, harga mulai, jam operasional.
- [ ] Halaman pilih jadwal: date strip 14 hari, grid per court, state slot.
- [ ] Skeleton/empty/error state untuk landing dan grid.
- [ ] Unit test pricing + availability lengkap.

**DoD:** mengubah harga di admin mengubah harga di grid publik; menambah closure membuat slot `closed`; semua unit test pricing/availability hijau; tidak ada slot di masa lalu.

## Phase 3 — Booking, hold, dan booking manual

Tujuan: slot bisa dikunci dan admin bisa mengelola booking; pembayaran masih manual.

- [ ] Form booking publik: nama, HP, email opsional, syarat, consent WA.
- [ ] `POST /api/public/bookings` dengan transaksi, unique constraint, idempotency key, hold 15 menit.
- [ ] Halaman pembayaran "bayar di venue" (sementara, sebelum Midtrans): kode booking + instruksi.
- [ ] Halaman status booking + lookup kode/4 digit + cookie grant.
- [ ] Worker expire hold; lepas slot; status `expired`.
- [ ] Admin: papan jadwal harian, daftar booking, detail booking.
- [ ] Booking manual (unpaid/deposit/paid full), catat pembayaran manual.
- [ ] Aksi status: confirm, complete, no_show, cancel.
- [ ] Audit log untuk aksi admin.
- [ ] Integration test: booking paralel, idempotency, expiry, manual payment.

**DoD:** dua browser tidak bisa memesan slot sama; hold habis melepas slot; admin bisa membuat booking walk-in dan menandainya selesai; semua invariant `04` diuji.

## Phase 4 — Pembayaran Midtrans

Tujuan: DP online benar-benar masuk dan mengonfirmasi booking.

- [ ] Adapter Midtrans: create Snap transaction, status check, signature verify.
- [ ] `POST /api/public/bookings` memanggil Snap; simpan token/redirect; handle kegagalan tanpa membatalkan booking.
- [ ] Halaman pembayaran + countdown hold + tombol buka Snap.
- [ ] Webhook `/api/webhooks/midtrans`: verifikasi, idempotensi, update payment/booking, enqueue WA (job dibuat walau worker belum ada).
- [ ] Rekonsiliasi 10 menit.
- [ ] Orphan/duplicate/needsReview + refund `requested`.
- [ ] Admin: daftar payment, detail, rekonsiliasi manual, catat pembayaran tunai.
- [ ] Unit test DP + signature; integration test webhook (valid, ganda, salah, amount beda, setelah expired).
- [ ] UAT sandbox: QRIS/VA sukses dan gagal.

**DoD:** booking online dengan Midtrans sandbox menjadi `confirmed` hanya via webhook valid; `paidAmount` tidak pernah dobel; pembayaran setelah expired menghasilkan refund request.

## Phase 5 — WhatsApp

Tujuan: pelanggan menerima konfirmasi dan pengingat; kegagalan WA tidak merusak booking.

- [ ] WAHA adapter (`getSessionStatus`, `sendText`) + normalisasi nomor.
- [ ] Worker job table + kirim + retry 3× + rate limit.
- [ ] Template `booking_confirmed`, `reminder_h1`, `reminder_h2`, `booking_rescheduled`, `booking_cancelled`.
- [ ] Trigger dari konfirmasi pembayaran, worker reminder, reschedule, cancel.
- [ ] Consent + opt-out (`STOP`) + webhook ack.
- [ ] Admin: halaman notifikasi, filter `failed`, retry, status sesi + QR.
- [ ] Unit test template; integration test opt-out, retry, WAHA mati.
- [ ] UAT dengan nomor asli.

**DoD:** konfirmasi terkirim < 60 detik setelah pembayaran (mode test); reminder tidak dobel; opt-out menghentikan pesan; WAHA mati tidak mengubah status booking.

## Phase 6 — Perubahan, refund, laporan

Tujuan: operasional lengkap setelah booking masuk.

- [ ] Pelanggan: ajukan batal + aturan 18 jam; ajukan reschedule (1×).
- [ ] Admin: setujui/tolak reschedule dengan cek slot ulang.
- [ ] Refund: request/approve/reject/process + validasi total + audit.
- [ ] Dashboard "Hari Ini" lengkap + "Perlu tindakan".
- [ ] Laporan pendapatan, piutang, okupansi, metode pembayaran.
- [ ] Daftar pelanggan + riwayat + catatan + opt-out manual.
- [ ] Halaman kebijakan, pengaturan venue, audit log, manajemen user/staff.
- [ ] Tutup hari checklist + ringkasan shift.
- [ ] Integration test cancel/refund/reschedule/report.

**DoD:** skenario batal → refund → laporan cocok; reschedule memindahkan slot tanpa bentrok; staff tidak bisa mengakses menu admin-only (API 403).

## Phase 7 — Hardening, UAT, go-live

Tujuan: siap dipakai venue nyata.

- [ ] Semua quality gate `13` hijau.
- [ ] E2E 12 skenario; manual UAT `13`.
- [ ] Security checklist `11` dan `14`.
- [ ] Backup harian + restore drill.
- [ ] Deploy VPS, domain, HTTPS, monitoring.
- [ ] Midtrans production + WAHA nomor venue.
- [ ] Latih admin/staff dengan data nyata (harga, court, jam).
- [ ] Buat catatan operasional 1 halaman: cara refund, cara scan ulang QR, siapa dihubungi saat Midtrans/WAHA mati.
- [ ] Tag rilis `v1.0.0`.

**DoD:** booking nyata pertama berhasil dari HP pelanggan, DP masuk, WA terkirim, admin melihatnya di dashboard, dan backup berjalan.

## Dependency order

```text
0 → 1 → 2 → 3 → 4 → 5 → 6 → 7
         │
         └── 3 butuh 2 (slot & harga)
             4 butuh 3 (booking)
             5 butuh 4 (konfirmasi) dan 3 (cancel)
             6 butuh 3–5
```

Fase 4 dan 5 tidak boleh dimulai sebelum Phase 3 stabil: tanpa penguncian slot yang benar, pembayaran hanya mempercepat kerugian.

## Implementation discipline

- Backup/git checkpoint sebelum setiap fase.
- Jangan menulis ulang dari nol; perbaiki bertahap.
- Jangan menambah layanan baru (Redis, queue, PostgreSQL) tanpa persetujuan; jika terpaksa, catat alasan dan dampaknya.
- Setiap perubahan menyentuh uang/slot harus disertai test.
- UI yang "kelihatan jalan" tetapi belum terhubung API bukan done.
- Jika dokumen bertentangan dengan kenyataan saat implementasi, hentikan, catat konflik di `README > Open questions`, dan pilih satu arah dengan persetujuan user.

## Instructions for the AI coding agent

1. **Audit dulu.** Baca semua dokumen 00–16, periksa folder kerja, dan pastikan tidak ada kode/data user yang akan tertimpa. Laporkan temuan sebelum menulis.
2. **Backup dulu.** Commit atau salin folder yang ada; jangan menghapus file yang tidak kamu buat.
3. **Ikuti fase.** Selesaikan satu fase + DoD sebelum lanjut. Jangan melompat ke Midtrans sebelum booking manual stabil.
4. **Jangan mengubah keputusan non-negotiables** di README (SQLite, satu proses, tanpa Redis, tanpa upload) tanpa persetujuan user.
5. **Jaga enum dan kontrak API** persis seperti `09` dan `10`. Jika perlu mengubah, perbarui dokumen terkait dalam commit yang sama.
6. **Uji setiap perubahan uang/slot.** Jangan menandai selesai tanpa `npm test` hijau dan bukti manual singkat.
7. **Jangan mengklaim integrasi berfungsi** tanpa UAT dengan sandbox/nomor uji.
8. **Laporkan:** fase yang selesai, file yang berubah, test yang dijalankan, yang belum bisa diuji, dan risiko.
