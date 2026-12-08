# 07 — Auth & Roles

## Goal

Admin dan staff bisa masuk dengan aman dari browser; pelanggan tidak perlu membuat akun tetapi tetap bisa melihat dan mengelola booking-nya lewat kode booking + nomor HP.

## User types

| Type | Cara masuk | Data |
|---|---|---|
| Admin | Email + password | `User` role `admin` |
| Staff | Email + password | `User` role `staff` |
| Pelanggan | Tidak login | `Customer` dibuat otomatis dari booking; akses lewat kode + 4 digit terakhir HP |

Tidak ada registrasi publik, OAuth, atau login pelanggan dengan password di MVP.

## Admin authentication

- Password di-hash dengan Argon2id (`memoryCost 19456`, `timeCost 2`, `parallelism 1`; sesuaikan saat implementasi).
- Minimal 12 karakter; tidak ada aturan komposisi kaku; tolak password yang ada di daftar 10.000 password umum (file lokal, bukan API).
- Login: `POST /api/admin/auth/login` dengan `email`, `password`.
- Rate limit: 5 percobaan / 15 menit per email + IP; setelah itu 429 dengan pesan generik.
- Respons login tidak membedakan "email tidak ada" dan "password salah": `INVALID_CREDENTIALS`.
- Session: token acak 32 byte, disimpan sebagai hash SHA-256 di tabel `Session`; cookie `arenaku_session` HttpOnly, Secure (production), SameSite=Lax, Path=/, Max-Age 8 jam (staff) atau 30 hari jika "Ingat saya" dicentang admin.
- Logout menghapus session di server, bukan hanya cookie.
- Session rotation saat login (buat token baru, hapus token lama untuk user tersebut jika melebihi 5 session aktif).
- Idle timeout: 8 jam; aktivitas memperpanjang maksimal sekali per 5 menit.

## Password reset (MVP)

Tidak ada email transaksional. Reset dilakukan oleh admin lain atau lewat CLI di server:

```bash
npm run user:reset-password -- --email admin@example.com
```

Perintah menulis hash baru dari input interaktif, tidak mencetak password, dan mencatat audit log `user.password_reset`. Jika hanya ada satu admin dan lupa password, developer menjalankan perintah ini lewat akses server.

## Authorization matrix

| Aksi | Admin | Staff | Pelanggan (via kode) |
|---|---|---|---|
| Lihat dashboard & jadwal | ✓ | ✓ | — |
| Buat booking manual | ✓ | ✓ | — |
| Catat pembayaran tunai/transfer | ✓ | ✓ | — |
| Tandai selesai / no-show | ✓ | ✓ | — |
| Batalkan booking | ✓ | ✓ | Hanya miliknya, sesuai kebijakan |
| Setujui reschedule | ✓ | — | Mengajukan saja |
| Proses refund | ✓ | — | Melihat status |
| Ubah lapangan & harga | ✓ | — | — |
| Blokir slot / hari libur | ✓ | — | — |
| Ubah pengaturan venue | ✓ | — | — |
| Undang/nonaktifkan user | ✓ | — | — |
| Lihat audit log | ✓ | — | — |
| Lihat laporan pendapatan | ✓ | — | — |
| Lihat nomor HP lengkap | ✓ | ✓ (hanya booking hari ini) | Nomor miliknya, tersamar |

Implementasi: middleware `requireRole("admin")` atau `requireRole("admin","staff")` di setiap route, bukan hanya menyembunyikan menu di UI. UI menyembunyikan tombol yang tidak diizinkan; server tetap menolak.

## Customer access

- Setelah booking, pelanggan menerima `bookingCode` (8 karakter alfanumerik tanpa huruf ambigu: `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`).
- Halaman `/booking/:code` meminta 4 digit terakhir nomor HP **sekali**, lalu menyimpan grant di cookie bertanda tangan (`booking_access`) selama 24 jam. Cookie yang sama juga ditetapkan langsung setelah booking berhasil dibuat, sehingga pelanggan bisa membuka halaman status tanpa memasukkan ulang nomor.
- Jangan pernah mengizinkan akses hanya dengan kode; kode bisa ditebak/dibagikan.
- Rate limit lookup: 10 percobaan / 10 menit per IP; setelah itu 429.
- Data yang ditampilkan: nama tersamar (`Budi S.`), jadwal, lapangan, status, nominal, sisa. Nomor HP lengkap hanya untuk pemilik setelah verifikasi.
- Tautan status di WA memakai kode booking; pelanggan tetap harus memasukkan 4 digit HP. Jangan menaruh token akses permanen di URL.
- Pembatalan/reschedule dari halaman publik memerlukan grant yang sama.

## Session and CSRF

- API admin memakai cookie session; semua mutasi (`POST/PATCH/DELETE`) wajib header `X-CSRF-Token` yang nilainya dikirim saat login dan disimpan di memory frontend (bukan localStorage).
- Alternatif yang dipakai: double-submit cookie `csrf` (non-HttpOnly) + header; server membandingkan keduanya dengan timing-safe compare.
- Endpoint publik tidak memakai CSRF karena tanpa cookie auth; dilindungi rate limit + idempotency key.
- Webhook memakai signature provider, bukan CSRF.

## Audit log

Dicatat untuk aksi berikut:

- login sukses/gagal (tanpa password), logout;
- pembuatan/Perubahan user;
- perubahan harga, lapangan, jam operasional, hari libur, closure;
- perubahan status booking (termasuk alasan);
- pembayaran manual, refund (request/approve/reject/process);
- perubahan pengaturan venue;
- kirim ulang notifikasi.

Field: `actorUserId`, `action`, `entityType`, `entityId`, `beforeJson`, `afterJson`, `ip`, `userAgent`, `createdAt`. Audit log tidak bisa dihapus lewat UI; retensi minimal 1 tahun.

## Secrets and accounts

- Tidak ada akun bersama. Setiap staff punya akun sendiri agar audit log bermakna.
- Nonaktifkan user (`isActive = false`) alih-alih menghapus; session aktif langsung dicabut.
- Kredensial awal admin dibuat lewat seed dari env `SEED_ADMIN_EMAIL` + `SEED_ADMIN_PASSWORD`, dan seed menolak berjalan di production jika password masih default.
- Tidak menyimpan password di chat, tiket, atau file planning.

## Security acceptance

- [ ] Cookie session tidak bisa dibaca JavaScript.
- [ ] Request admin tanpa session → 401; staff ke endpoint admin → 403.
- [ ] 6 login gagal berturut-turut → 429.
- [ ] Logout mencabut session di server (cookie lama tidak berlaku).
- [ ] Akses booking dengan kode benar + 4 digit salah → 403 setelah rate limit.
- [ ] Setiap aksi uang/jadwal di atas menghasilkan audit log.
- [ ] Tidak ada endpoint yang menerima `role` dari body untuk menaikkan hak akses.
